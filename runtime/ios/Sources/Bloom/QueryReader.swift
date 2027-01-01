// A view owns a reader. The cache owns the request, shared by every reader of
// the key. A late reply can never fill an evicted, superseded or cancelled key.
import Foundation
import Observation

public enum QueryRefetch: Sendable { case active, all, never }

/// What a view reads. A placeholder belongs to its reader and never enters the shared cache.
@MainActor
public struct QueryState<T> {
  public let value: T?
  public let isLoading: Bool
  public let isStale: Bool
  public let updatedAt: Date?
  public let isFetching: Bool
  public let isRefetching: Bool
  public let error: (any Error)?
  public let isPlaceholder: Bool
  public let isPaused: Bool
  public var isFailed: Bool { value == nil && error != nil }
  let refresh: @MainActor () async throws -> Void
  public func refetch() async throws { try await refresh() }
}

/// Only option or key changes restart the view's task. A freshly created
/// closure during a redraw is not a new subscription.
public struct QueryIdentity: Equatable, Sendable {
  let key: QueryKey
  let enabled: Bool
  let staleTime: Duration
  let gcTime: Duration
  let retry: QueryRetry
  let interval: Duration?
  let onFocus: Bool
  let onScreenFocus: Bool
}

/// One reader's observation of an existing QuerySpec or a keyed fetch.
@MainActor
public struct QueryRequest<T> {
  public let identity: QueryIdentity
  let load: QueryFetch
  let project: @MainActor (Any) -> T?
  let keepsPrevious: Bool
  let placeholder: (@MainActor (T?, QueryKey?) -> T?)?

  public init(_ spec: QuerySpec<T>) {
    self.init(key: spec.key, enabled: spec.enabled, staleTime: spec.staleTime, gcTime: spec.gcTime,
      retry: spec.retry, persists: spec.persists, fetch: spec.fetch)
  }

  public init(
    key: QueryKey,
    enabled: Bool = true, staleTime: Duration? = nil, gcTime: Duration? = nil, retry: QueryRetry? = nil,
    refetchInterval: Duration? = nil, refetchOnFocus: Bool = true, refetchOnScreenFocus: Bool = false,
    keepsPrevious: Bool = false, placeholder: (@MainActor (T?, QueryKey?) -> T?)? = nil, persists: Bool = true,
    fetch: @escaping @MainActor (TaskSignal) async throws -> T
  ) {
    self.init(key: key, select: { $0 }, enabled: enabled, staleTime: staleTime, gcTime: gcTime, retry: retry,
      refetchInterval: refetchInterval, refetchOnFocus: refetchOnFocus, refetchOnScreenFocus: refetchOnScreenFocus,
      keepsPrevious: keepsPrevious, placeholder: placeholder, persists: persists, fetch: fetch)
  }

  public init<Raw>(
    key: QueryKey, select: @escaping @MainActor (Raw) -> T,
    enabled: Bool = true, staleTime: Duration? = nil, gcTime: Duration? = nil, retry: QueryRetry? = nil,
    refetchInterval: Duration? = nil, refetchOnFocus: Bool = true, refetchOnScreenFocus: Bool = false,
    keepsPrevious: Bool = false, placeholder: (@MainActor (T?, QueryKey?) -> T?)? = nil, persists: Bool = true,
    fetch: @escaping @MainActor (TaskSignal) async throws -> Raw
  ) {
    let identity = QueryIdentity(key: key, enabled: enabled, staleTime: staleTime ?? .zero,
      gcTime: gcTime ?? .minutes(5), retry: retry ?? .count(3), interval: refetchInterval,
      onFocus: refetchOnFocus, onScreenFocus: refetchOnScreenFocus)
    self.identity = identity
    self.keepsPrevious = keepsPrevious
    self.placeholder = placeholder
    self.project = { raw in (raw as? Raw).map(select) }
    // Hold Optional.none as a successful response, not an empty cache entry.
    self.load = QueryFetch(retry: identity.retry, fetch: { signal in try await fetch(signal) as Any })
    // The Swift cache is in memory only. Never persist data to implement a reader.
  }
}

struct QueryFetch {
  let retry: QueryRetry
  let fetch: @MainActor (TaskSignal) async throws -> Any
}

/// The observable part of one key. Only the result and read status affect
/// rendering. Retain the last fetch through the configured cache lifetime
/// so an explicit invalidate(refetch: .all) can also refresh an idle key.
@MainActor
@Observable
final class QueryRead {
  let key: QueryKey
  private(set) var updatedAt: Date?
  // Observing a single key should not redraw it whenever another key changes.
  private(set) var value: Any?
  private(set) var invalidated = false
  private(set) var error: (any Error)?
  private(set) var fetching = false
  private(set) var paused = false
  @ObservationIgnored private(set) var last: QueryFetch?
  @ObservationIgnored private var subscribers: [UUID: QueryFetch?] = [:]
  @ObservationIgnored private var flight: Task<Void, any Error>?
  @ObservationIgnored private var cancellation: TaskSignal?
  @ObservationIgnored private var expiry: Task<Void, Never>?
  @ObservationIgnored private var gcTime = Duration.zero

  init(_ key: QueryKey) { self.key = key }

  var isIdle: Bool { subscribers.isEmpty }
  var active: QueryFetch? { subscribers.values.compactMap { $0 }.first }

  func attach(_ token: UUID, _ load: QueryFetch?, gcTime: Duration) {
    expiry?.cancel()
    expiry = nil
    subscribers[token] = .some(load)
    self.gcTime = max(self.gcTime, gcTime)
  }

  func detach(_ token: UUID, cache: QueryCache) {
    subscribers.removeValue(forKey: token)
    guard isIdle else { return }
    cancel()
    expiry = Task { [weak self, weak cache, gcTime] in
      do { try await Task.sleep(for: gcTime) } catch { return }
      guard let self, !Task.isCancelled else { return }
      cache?.expire(self)
    }
  }

  func stale(after time: Duration) -> Bool {
    guard !invalidated, let updatedAt else { return true }
    return Date.now.timeIntervalSince(updatedAt) >= time.seconds
  }

  func received(_ value: Any?) {
    self.value = value
    updatedAt = value == nil ? nil : .now
    invalidated = false
    error = nil
  }

  func invalidate() { invalidated = true }

  func cancel() {
    let signal = cancellation
    cancellation = nil
    let task = flight
    flight = nil
    fetching = false
    paused = false
    signal?.cancel()
    task?.cancel()
  }

  func discard() {
    cancel()
    expiry?.cancel()
    expiry = nil
    error = nil
    updatedAt = nil
    value = nil
    invalidated = false
    last = nil
  }

  private func awaitNetwork(_ signal: TaskSignal) async throws {
    guard !NetworkStatus.isOnline else { return }
    paused = true
    let changes = AsyncStream<Void>.makeStream(bufferingPolicy: .bufferingNewest(1))
    let stop = NetworkStatus.onChange { changes.continuation.yield(()) }
    defer {
      stop()
      changes.continuation.finish()
      if cancellation === signal { paused = false }
    }
    if !NetworkStatus.isOnline {
      for await _ in changes.stream where NetworkStatus.isOnline { break }
    }
    try signal.checkCancellation()
  }

  /// Refetching may replace a stale read in flight. Normal mounts join it.
  @discardableResult
  func run(_ load: QueryFetch, cache: QueryCache, force: Bool = false) -> Task<Void, any Error> {
    if let flight, !force { return flight }
    if flight != nil { cancel() }
    let signal = TaskSignal()
    cancellation = signal
    last = load
    fetching = true
    let task = Task<Void, any Error> { @MainActor in
      defer {
        if self.cancellation === signal {
          self.fetching = false
          self.cancellation = nil
          self.flight = nil
        }
      }
      var failures = 0
      while true {
        try signal.checkCancellation()
        try await self.awaitNetwork(signal)
        try signal.checkCancellation()
        do {
          let value = try await load.fetch(signal)
          try signal.checkCancellation()
          cache.set(self.key, value)
          return
        } catch {
          guard !signal.isCancelled, !isCancelled(error) else { throw CancellationError() }
          let retry: Bool
          switch load.retry {
          case .never: retry = false
          case .count(let count): retry = failures < count
          case .always: retry = true
          }
          guard retry else { self.error = error; throw error }
          let seconds = min(30, 1 << min(failures, 5))
          failures += 1
          try await Task.sleep(for: .seconds(seconds))
        }
      }
    }
    flight = task
    return task
  }
}
