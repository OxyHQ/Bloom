import Foundation
import Testing
@testable import Bloom

@MainActor @Suite struct QueryReaderTests {
  private struct Refusal: Error {}

  /// Wait for task handoff without depending on a timer or a real service.
  private func until(_ condition: () -> Bool) async throws {
    let start = ContinuousClock.now
    while !condition() {
      if start.duration(to: .now) > .seconds(3) {
        Issue.record("The query did not settle")
        throw CancellationError()
      }
      await Task.yield()
    }
  }

  @Test func viewsShareOneReadAndOnlyTheLastLeavingCancelsIt() async throws {
    let cache = QueryCache()
    let first = QueryReader<Int>(cache: cache)
    let second = QueryReader<Int>(cache: cache)
    var calls = 0
    var started: TaskSignal?
    let request = QueryRequest<Int>(key: ["demo", 1], retry: .never) { signal in
      calls += 1
      started = signal
      await Task.cancellation
      return 13
    }
    let one = Task { await first.observe(request) }
    let two = Task { await second.observe(request) }
    defer { one.cancel(); two.cancel() }
    try await until { started != nil && second.state(request).isFetching && first.state(request).isFetching }
    #expect(calls == 1)
    #expect(first.state(request).isLoading)
    one.cancel()
    await one.value
    #expect(started?.isCancelled == false)
    two.cancel()
    await two.value
    #expect(started?.isCancelled == true)
    await Task.yield()
    let value: Int? = cache.get(["demo", 1])
    #expect(value == nil)
  }

  @Test func invalidationTargetsTheRightActiveKeysAndLateRepliesStayDiscarded() async throws {
    let cache = QueryCache()
    let reader = QueryReader<Int>(cache: cache)
    var calls = 0
    let query = QueryRequest<Int>(key: ["demo", 2], staleTime: .minutes(5), retry: .never) { _ in
      calls += 1
      if calls == 1 { await Task.cancellation; return -1 }
      return calls
    }
    let task = Task { await reader.observe(query) }
    defer { task.cancel() }
    try await until { calls == 1 }
    cache.invalidate(exactly: ["demo"])
    #expect(calls == 1)
    cache.invalidate(["demo"])
    try await until { reader.state(query).value == 2 }
    #expect(!reader.state(query).isStale)
    cache.invalidate(where: { $0 == ["demo", 2] }, refetch: .never)
    #expect(reader.state(query).isStale)
    #expect(calls == 2)
    try await reader.state(query).refetch()
    #expect(reader.state(query).value == 3)
    cache.remove(["demo"])
    try await until { reader.state(query).value == 4 }
    await cache.refetch(["demo"])
    #expect(reader.state(query).value == 5)
    let other = QueryRequest<Int>(key: ["demo", 9]) { _ in 9 }
    #expect(reader.state(other).value == nil)
    #expect(reader.state(other).isLoading)
  }

  @Test func aTypedOptionalResponseCanBeCachedAndOptimisticWritesAreVisible() async throws {
    let cache = QueryCache()
    var calls = 0
    let spec = QuerySpec<String?>(key: ["person", "a"], staleTime: .minutes(1)) { _ in calls += 1; return nil }
    #expect(cache.get(spec.key) as String?? == nil)
    #expect(cache.get(spec.key) as Any? == nil)
    let request = QueryRequest(spec)
    let reader = QueryReader<String?>(cache: cache)
    let task = Task { await reader.observe(request) }
    defer { task.cancel() }
    try await until { !reader.state(request).isLoading }
    let state = reader.state(request)
    #expect(state.value != nil)
    #expect(state.value! == nil)
    #expect(!state.isFailed)
    let second = try await cache.fetch(spec)
    #expect(second == nil)
    #expect(calls == 1)
    let record = cache.optimistic { cache.set(spec.key, "pending") }
    #expect(reader.state(request).value == "pending")
    cache.rollback(record)
    #expect(reader.state(request).value! == nil)
  }

  @Test func aDisabledReadStaysDisabledAndAnErrorCanBeRetried() async throws {
    let cache = QueryCache()
    let reader = QueryReader<String>(cache: cache)
    var calls = 0
    let disabled = QueryRequest<String>(key: ["demo"], enabled: false) { _ in calls += 1; return "wrong" }
    let paused = Task { await reader.observe(disabled) }
    await Task.yield()
    cache.invalidate(["demo"], refetch: .all)
    paused.cancel()
    await paused.value
    #expect(calls == 0)
    let request = QueryRequest<String>(key: ["demo"], retry: .never) { _ in
      calls += 1
      if calls == 1 { throw Refusal() }
      return "ready"
    }
    let task = Task { await reader.observe(request) }
    defer { task.cancel() }
    try await until { reader.state(request).isFailed }
    #expect(!reader.state(request).isLoading)
    try await reader.state(request).refetch()
    #expect(reader.state(request).value == "ready")
    #expect(reader.state(request).error == nil)
  }

  @Test func selectedRowsDoNotReplaceRawDataAndThePlaceholderStaysLocal() async throws {
    let cache = QueryCache()
    let reader = QueryReader<Int>(cache: cache)
    let query = QueryRequest<Int>(key: ["letters"], select: { (v: [String]) in v.count }) { _ in ["a", "b"] }
    let task = Task { await reader.observe(query) }
    defer { task.cancel() }
    try await until { reader.state(query).value == 2 }
    task.cancel()
    await task.value
    let entries: [String]? = cache.get(["letters"])
    #expect(entries == ["a", "b"])
    let next = QueryRequest<Int>(key: ["next"], keepsPrevious: true) { _ in 3 }
    #expect(reader.state(next).value == 2)
    #expect(reader.state(next).isPlaceholder)
    let unrelated = QueryReader<Int>(cache: cache)
    #expect(unrelated.state(next).value == nil)
  }

  @Test func activeInvalidationLeavesAnIdleReadAloneAndAllRefreshesIt() async throws {
    let cache = QueryCache()
    var calls = 0
    let spec = QuerySpec<Int>(key: ["idle"], staleTime: .minutes(1)) { _ in
      calls += 1
      return calls
    }
    await cache.prefetch(spec)
    cache.invalidate(["idle"])
    await Task.yield()
    #expect(calls == 1)
    cache.invalidate(["idle"], refetch: .all)
    try await until { cache.get(["idle"]) as Int? == 2 }
    #expect(calls == 2)
    cache.remove(["idle"])
    #expect(cache.get(["idle"]) as Int? == nil)
  }

  @Test func focusRespectsTheOptOutAndCanBeRequestedForAScreen() async throws {
    let cache = QueryCache()
    let reader = QueryReader<Int>(cache: cache)
    var calls = 0
    let query = QueryRequest<Int>(key: ["focus"], refetchOnFocus: false, refetchOnScreenFocus: true) { _ in
      calls += 1
      return calls
    }
    let task = Task { await reader.observe(query) }
    defer { task.cancel() }
    try await until { reader.state(query).value == 1 }
    reader.focus(false, request: query)
    reader.focus(true, request: query)
    await Task.yield()
    #expect(calls == 1)
    reader.screenFocused(query)
    try await until { reader.state(query).value == 2 }
  }
}
