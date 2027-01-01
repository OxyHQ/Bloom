// Bloom (data): `QueryCache`, the app's values by key, and `Mutation`, a change sent to the server that edits the cache at once
// (`optimistic:`), puts the server's answer in its place (`reconcile:`) and, when it fails, undoes the edit or leaves what
// `rollback:` says. The standard library's Data.bloom, which the web and Android compile, written in Swift for the runtime with its
// rules; its tests are QueryCacheTests.swift (the data conformance's `mutations` and `update-where` scenarios, and the package
// tests of a mutation's outcome and of reconcile/rollback).
//
// The keyed readers in QueryReader.swift share these values and observe an optimistic change and its rollback.
import Foundation
import Observation

/// A key of the cache: a list of JSON values (`["post", id]`), matched by its start (`["post"]` takes every post).
public typealias QueryKey = [JSONValue]

/// A query's retry policy. With no policy the cache uses its default.
public enum QueryRetry: Equatable, Sendable {
  case never
  case count(Int)
  case always
}

/// A typed description of one keyed read (Data.bloom). Creating the description does not start a request.
/// The fetch runs on the cache's actor so a host can safely capture its observable account or store.
public struct QuerySpec<T>: Sendable {
  public let key: QueryKey
  public let enabled: Bool
  public let staleTime: Duration?
  public let gcTime: Duration?
  public let retry: QueryRetry?
  public let persists: Bool
  let fetch: @MainActor (TaskSignal) async throws -> T

  public init(
    key: QueryKey,
    enabled: Bool = true,
    staleTime: Duration? = nil,
    gcTime: Duration? = nil,
    retry: QueryRetry? = nil,
    persists: Bool = true,
    _ fetch: @escaping @MainActor (TaskSignal) async throws -> T
  ) {
    self.key = key
    self.enabled = enabled
    self.staleTime = staleTime
    self.gcTime = gcTime
    self.retry = retry
    self.persists = persists
    self.fetch = fetch
  }
}

/// What one optimistic change replaced, by key: what a rollback puts back.
public final class QueryRecord {
  fileprivate var snapshots: [String: QueryEntry] = [:]
  fileprivate var order: [String] = []
}

/// One key's value (`held`, none while it holds none) and how many times it changed.
fileprivate struct QueryEntry {
  let key: QueryKey
  var value: Any?
  var revision = 0
}

/// The app's cache of values by key.
///
///     QueryCache.shared.update(["post", id]) { (post: Post?) in post?.with(liked: true) }
///     let me: Account? = QueryCache.shared.get(["me"])
@MainActor
@Observable
public final class QueryCache {
  /// The app's one cache.
  public static let shared = QueryCache()

  private var entries: [String: QueryEntry] = [:]
  @ObservationIgnored var reads: [String: QueryRead] = [:]
  private var pendingMutations: [String: [QueryPending]] = [:]
  /// The optimistic change being recorded (`Mutation`'s `optimistic:` runs synchronously on the main actor).
  @ObservationIgnored private var recording: QueryRecord?

  public init() {}

  /// The value held for `key`, or `none`.
  public func get<T>(_ key: QueryKey) -> T? {
    // Casting Optional.none directly to Any or an optional T would turn a
    // missing entry into a successful read whose payload happened to be nil.
    guard let held = entries[hashKey(key)]?.value else { return nil }
    return held as? T
  }

  /// Holds `value` for `key`.
  public func set<T>(_ key: QueryKey, _ value: T) { update(key) { (_: T?) in value } }

  /// Holds `change` of the value held for `key` (`none` from it changes nothing). In a `Mutation`'s `optimistic:`, it is rolled
  /// back when the mutation throws.
  public func update<T>(_ key: QueryKey, _ change: (T?) -> T?) {
    let hash = hashKey(key)
    guard let next = change(get(key)) else { return }
    write(hash, key, next)
  }

  /// Holds `change` of the value of every key `matches` takes that holds one (`none` from it leaves that key alone). `matches` must
  /// pick keys holding values of one type. In a `Mutation`'s `optimistic:`, every key it changes is rolled back when it throws.
  public func update<T>(where matches: (QueryKey) -> Bool, _ change: (T) -> T?) {
    for (hash, entry) in entries.sorted(by: { $0.key < $1.key }) where matches(entry.key) {
      guard let held = entry.value as? T, let next = change(held) else { continue }
      write(hash, entry.key, next)
    }
  }

  /// Forgets every key starting with `key`.
  public func remove(_ key: QueryKey) {
    for (hash, entry) in entries where startsWith(entry.key, key) { entries.removeValue(forKey: hash) }
    for (hash, read) in reads where startsWith(read.key, key) {
      read.discard()
      if read.isIdle { reads.removeValue(forKey: hash) }
      else if let active = read.active { read.run(active, cache: self) }
    }
  }

  func expire(_ read: QueryRead) {
    let hash = hashKey(read.key)
    guard reads[hash] === read, read.isIdle else { return }
    read.discard()
    reads.removeValue(forKey: hash)
    entries.removeValue(forKey: hash)
  }

  /// The inputs of the mutations with key `key` in flight.
  public func pending<A>(_ key: QueryKey) -> [A] { (pendingMutations[hashKey(key)] ?? []).compactMap { $0.input as? A } }

  /// How many times the value of `key` changed (a value equal to the one held is no change, as the web's structural sharing).
  func revision(_ key: QueryKey) -> Int { entries[hashKey(key)]?.revision ?? 0 }

  // MARK: Mutations

  /// A mutation with key `key` started with `input`: until `done` is called, `pending` lists it.
  func mutationStarted(_ key: QueryKey, _ input: Any) -> () -> Void {
    let hash = hashKey(key)
    let token = QueryPending(input: input)
    pendingMutations[hash, default: []].append(token)
    return { [weak self] in
      guard let self else { return }
      self.pendingMutations[hash]?.removeAll { $0 === token }
      if self.pendingMutations[hash]?.isEmpty == true { self.pendingMutations.removeValue(forKey: hash) }
    }
  }

  /// Runs `change`, recording what each key it writes held before: what `rollback` puts back.
  func optimistic(_ change: () -> Void) -> QueryRecord {
    let record = QueryRecord()
    let outer = recording
    recording = record
    defer { recording = outer }
    change()
    return record
  }

  /// Puts back what an optimistic change replaced.
  func rollback(_ record: QueryRecord) {
    for hash in record.order {
      guard let before = record.snapshots[hash] else { continue }
      reads[hash]?.received(before.value)
      if before.value == nil {
        entries.removeValue(forKey: hash)
      } else {
        var restored = before
        restored.revision = (entries[hash]?.revision ?? before.revision) + 1
        entries[hash] = restored
      }
    }
  }

  // MARK: Internals

  private func write(_ hash: String, _ key: QueryKey, _ value: Any) {
    let old = entries[hash]
    if let recording, recording.snapshots[hash] == nil {
      recording.snapshots[hash] = old ?? QueryEntry(key: key, value: nil)
      recording.order.append(hash)
    }
    reads[hash]?.received(value)
    if let held = old?.value, same(held, value) { return }
    entries[hash] = QueryEntry(key: key, value: value, revision: (old?.revision ?? 0) + 1)
  }
}

/// A mutation in flight: its input, listed by `QueryCache.pending`.
private final class QueryPending {
  let input: Any
  init(input: Any) { self.input = input }
}

/// A key as the cache holds it: its JSON text.
func hashKey(_ key: QueryKey) -> String { JSON.stringify(.array(key)) }

/// Whether `key` starts with `prefix`.
func startsWith(_ key: QueryKey, _ prefix: QueryKey) -> Bool {
  prefix.count <= key.count && zip(key, prefix).allSatisfy { $0 == $1 }
}

/// Whether two values are equal where Swift can tell (`Hashable` ones): the web's structural sharing keeps the value held, so a
/// write of an equal value is no change.
private func same(_ a: Any, _ b: Any) -> Bool {
  guard let a = a as? AnyHashable, let b = b as? AnyHashable else { return false }
  return a == b
}

/// What a mutation's success or failure tells the person (`success:`, `failure:`): BloomUI's toasts set it.
@MainActor
public enum MutationNotices {
  /// Shows `message` as a toast of `type` (`success`, `error`); none until a toast host is drawn.
  public static var show: ((String, String) -> Void)?
}

/// A change sent to the server: `isPending` while it runs, `error` when it failed, and an optimistic edit of the cache
/// (`optimistic:`) that is rolled back when it throws, or left as `rollback:` says; `reconcile:` puts the server's answer in its
/// place.
///
///     let like = Mutation(key: ["post-like"], optimistic: { cache, id in cache.update(["post", id]) { (post: Post?) in post?.liked() } }) {
///       (id: String) in try await api.like(id)
///     }
///     try await like(id)
@MainActor
@Observable
public final class Mutation<Input, Output> {
  /// The key `QueryCache.shared.pending(key)` lists its calls under.
  public let key: QueryKey
  /// A call is running.
  public private(set) var isPending = false
  /// The last call's error (`none` once a call succeeds).
  public private(set) var error: (any Error)?
  @ObservationIgnored var perform: @MainActor (Input) async throws -> Output
  @ObservationIgnored var optimistic: ((QueryCache, Input) -> Void)?
  @ObservationIgnored var reconcile: ((QueryCache, Output, Input) -> Void)?
  @ObservationIgnored var rollback: ((QueryCache, any Error, Input) -> Void)?
  @ObservationIgnored var onSuccess: ((Output, Input) -> Void)?
  @ObservationIgnored var onError: ((any Error, Input) -> Void)?
  @ObservationIgnored var onSettled: (() -> Void)?
  @ObservationIgnored var success: String?
  @ObservationIgnored var failure: String?

  public init(
    key: QueryKey = [],
    success: String? = nil,
    failure: String? = nil,
    optimistic: ((QueryCache, Input) -> Void)? = nil,
    reconcile: ((QueryCache, Output, Input) -> Void)? = nil,
    rollback: ((QueryCache, any Error, Input) -> Void)? = nil,
    onSuccess: ((Output, Input) -> Void)? = nil,
    onError: ((any Error, Input) -> Void)? = nil,
    onSettled: (() -> Void)? = nil,
    _ perform: @escaping @MainActor (Input) async throws -> Output
  ) {
    self.key = key
    self.success = success
    self.failure = failure
    self.perform = perform
    self.optimistic = optimistic
    self.reconcile = reconcile
    self.rollback = rollback
    self.onSuccess = onSuccess
    self.onError = onError
    self.onSettled = onSettled
  }

  /// Runs the mutation: its result (reconciled into the cache), or what it threw (after the optimistic edit is rolled back, or
  /// left as `rollback:` says).
  public func callAsFunction(_ input: Input) async throws -> Output {
    let cache = QueryCache.shared
    isPending = true
    error = nil
    let done = cache.mutationStarted(key, input as Any)
    var record: QueryRecord?
    if let change = optimistic { record = cache.optimistic { change(cache, input) } }
    do {
      let output = try await perform(input)
      reconcile?(cache, output, input)
      done()
      isPending = false
      if let message = success { MutationNotices.show?(message, "success") }
      onSuccess?(output, input)
      onSettled?()
      return output
    } catch {
      if let keep = rollback {
        keep(cache, error, input)
      } else if let record {
        cache.rollback(record)
      }
      done()
      isPending = false
      self.error = error
      if let message = failure, !isCancelled(error) { MutationNotices.show?(message, "error") }
      onError?(error, input)
      onSettled?()
      throw error
    }
  }

  /// Starts the mutation without waiting for it (its handlers see the outcome).
  public func start(_ input: Input) {
    Task { _ = try? await self.callAsFunction(input) }
  }

  /// Runs the mutation: its result, or `none` when it failed (and was rolled back).
  public func run(_ input: Input) async -> Output? {
    try? await callAsFunction(input)
  }

  /// The `@Model` stores' mutation: `optimistic` edits the stores, and the stores roll it back when `perform` throws.
  ///
  ///     let like = Mutation.make("like", optimistic: { (post: Post) in _ = Post.store.update(post.id) { $0.liked(!post.isLiked) } }) {
  ///       post in try await api.post("posts/\\(post.id)/like")
  ///     }
  ///     await like.run(post)
  public static func make(
    _ name: String,
    optimistic: ((Input) -> Void)? = nil,
    _ perform: @escaping @MainActor (Input) async throws -> Output
  ) -> Mutation<Input, Output> {
    Mutation(key: [.string(name)]) { input in
      let layer = MutationLayer()
      if let optimistic { MutationLayer.$current.withValue(layer) { optimistic(input) } }
      do {
        let output = try await perform(input)
        layer.commit()
        return output
      } catch {
        layer.drop()
        throw error
      }
    }
  }
}
