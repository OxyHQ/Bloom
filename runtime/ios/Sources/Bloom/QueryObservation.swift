import Foundation
import Observation

extension QueryCache {
  func read(_ key: QueryKey) -> QueryRead {
    let hash = hashKey(key)
    if let held = reads[hash] { return held }
    let next = QueryRead(key)
    if let value: Any = get(key) { next.received(value) }
    reads[hash] = next
    return next
  }

  /// Invalidation marks inactive values stale as well. A disabled observer
  /// does not supply a fetch and cannot accidentally be enabled by a mutation.
  public func invalidate(_ key: QueryKey, refetch: QueryRefetch = .active) {
    invalidate(where: { startsWith($0, key) }, refetch: refetch)
  }

  public func invalidate(exactly key: QueryKey, refetch: QueryRefetch = .active) {
    invalidate(where: { $0 == key }, refetch: refetch)
  }

  public func invalidate(where matches: (QueryKey) -> Bool, refetch: QueryRefetch = .active) {
    for entry in reads.values where matches(entry.key) {
      entry.invalidate()
      let candidate = entry.active ?? (refetch == .all && entry.isIdle ? entry.last : nil)
      if refetch != .never, let candidate { entry.run(candidate, cache: self, force: true) }
    }
  }

  public func cancel(_ key: QueryKey) {
    for entry in reads.values where startsWith(entry.key, key) { entry.cancel() }
  }

  public func refetch(_ key: QueryKey) async {
    var tasks: [Task<Void, any Error>] = []
    for entry in reads.values where startsWith(entry.key, key) {
      if let active = entry.active { tasks.append(entry.run(active, cache: self, force: true)) }
    }
    for task in tasks { _ = try? await task.value }
  }

  public func fetch<T>(_ spec: QuerySpec<T>) async throws -> T {
    let request = QueryRequest(spec)
    let entry = read(spec.key)
    let token = UUID()
    entry.attach(token, nil, gcTime: request.identity.gcTime)
    defer { entry.detach(token, cache: self) }
    if !entry.stale(after: request.identity.staleTime), let value: T = get(spec.key) { return value }
    try await entry.run(request.load, cache: self).value
    guard let value: T = get(spec.key) else { throw CancellationError() }
    return value
  }

  public func prefetch<T>(_ spec: QuerySpec<T>) async {
    _ = try? await fetch(spec)
  }
}

/// One reader per SwiftUI identity. The key to display comes from this render,
/// never from the previous task: a new prop cannot flash the last key's value.
@MainActor
@Observable
public final class QueryReader<T> {
  private let cache: QueryCache
  private var current: QueryRead?
  @ObservationIgnored private var currentToken: UUID?
  @ObservationIgnored private var previous: (key: QueryKey, value: T)?
  @ObservationIgnored private var inFocus = true

  public init(cache: QueryCache = .shared) { self.cache = cache }

  public func state(_ request: QueryRequest<T>) -> QueryState<T> {
    let options = request.identity
    let key = options.key
    let entry = current?.key == key ? current : nil
    let held: Any? = if let entry { entry.value } else { cache.get(key) }
    let selected = held.flatMap(request.project)
    let before = previous?.key == key ? nil : previous
    let placeholder = selected != nil ? nil : request.placeholder?(before?.value, before?.key)
      ?? (request.keepsPrevious ? before?.value : nil)
    let paused = entry?.paused == true
    let fetching = entry?.fetching == true && !paused
    let error = entry?.error
    return QueryState(
      value: selected ?? placeholder, isLoading: selected == nil && placeholder == nil && (fetching || error == nil),
      isStale: selected == nil || entry?.stale(after: options.staleTime) != false,
      updatedAt: selected == nil ? nil : entry?.updatedAt, isFetching: fetching,
      isRefetching: fetching && selected != nil, error: error, isPlaceholder: placeholder != nil,
      isPaused: paused,
      refresh: { [weak self] in
        guard let self, let active = self.current, active.key == key else { throw CancellationError() }
        try await active.run(request.load, cache: self.cache, force: true).value
      })
  }

  public func observe(_ request: QueryRequest<T>) async {
    guard !Task.isCancelled else { return }
    let options = request.identity
    let entry = cache.read(options.key)
    let token = UUID()
    entry.attach(token, options.enabled ? request.load : nil, gcTime: options.gcTime)
    currentToken = token
    current = entry
    defer {
      if currentToken == token {
        if let held: Any = cache.get(entry.key), let value = request.project(held) {
          previous = (entry.key, value)
        }
        current = nil
        currentToken = nil
      }
      entry.detach(token, cache: cache)
    }
    if options.enabled, entry.stale(after: options.staleTime) {
      entry.run(request.load, cache: cache)
    }
    guard options.enabled, let interval = options.interval, interval > .zero else {
      await Task.cancellation
      return
    }
    while !Task.isCancelled {
      do { try await Task.sleep(for: interval) } catch { return }
      if inFocus, !Task.isCancelled { entry.run(request.load, cache: cache) }
    }
  }

  public func focus(_ focused: Bool, request: QueryRequest<T>) {
    let regained = focused && !inFocus
    inFocus = focused
    let options = request.identity
    guard regained, options.enabled, options.onFocus, let current, current.key == options.key,
          current.stale(after: options.staleTime) else { return }
    current.run(request.load, cache: cache)
  }

  public func screenFocused(_ request: QueryRequest<T>) {
    let options = request.identity
    guard options.enabled, options.onScreenFocus, let current, current.key == options.key,
          current.stale(after: options.staleTime) else { return }
    current.run(request.load, cache: cache)
  }
}
