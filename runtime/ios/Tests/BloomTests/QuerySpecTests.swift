import Testing
@testable import Bloom

@MainActor @Suite struct QuerySpecTests {
  private struct Rejected: Error {}

  @Test func constructingAQueryKeepsItsReadLazyAndItsDefaultsUnset() async throws {
    let signal = TaskSignal()
    var calls = 0
    let query = QuerySpec(key: ["profile", "ada"]) { cancellation in
      #expect(cancellation === signal)
      calls += 1
      return "Ada"
    }
    #expect(calls == 0)
    #expect(query.key == ["profile", "ada"])
    #expect(query.enabled && query.persists)
    #expect(query.staleTime == nil && query.gcTime == nil && query.retry == nil)
    #expect(try await query.fetch(signal) == "Ada")
    #expect(calls == 1)
  }

  @Test func sharedDescriptorKeepsAnOptionalResultAndAllReaderOptions() async throws {
    let query = QuerySpec<String?>(key: ["lookup", 1, false], enabled: false, staleTime: .minutes(5),
      gcTime: .minutes(20), retry: .count(2), persists: false) { _ in nil }
    #expect(query.key == ["lookup", 1, false])
    #expect(!query.enabled && !query.persists)
    #expect(query.staleTime == .seconds(300))
    #expect(query.gcTime == .seconds(1200))
    #expect(query.retry == .count(2))
    #expect(try await query.fetch(TaskSignal()) == nil)
  }

  @Test func readsPreserveThrownFailuresAndCancellation() async {
    let failure = QuerySpec<Int>(key: ["error"], retry: .never) { _ in throw Rejected() }
    await #expect(throws: Rejected.self) { try await failure.fetch(TaskSignal()) }
    let query = QuerySpec(key: ["cancelled"], retry: .always) { signal in
      try signal.checkCancellation()
      return 1
    }
    let signal = TaskSignal()
    signal.cancel()
    await #expect(throws: CancellationError.self) { try await query.fetch(signal) }
  }
}
