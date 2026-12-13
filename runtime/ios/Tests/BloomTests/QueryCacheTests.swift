import Foundation
import Testing
@testable import Bloom

// Data.bloom's `QueryCache` and `Mutation` on the Swift runtime: the data conformance's `mutations` and `update-where` scenarios
// (compiler/crates/native/tests/data, which the web and Android run) and the package tests of a mutation's outcome and of
// reconcile/rollback (compiler/crates/bloomc/tests/primitives-package).

private struct Refused: Error {}

/// A call the test answers: started, then resolved or rejected.
@MainActor private final class Manual<T: Sendable> {
  private var waiting: [CheckedContinuation<T, any Error>] = []
  var calls = 0
  func call() async throws -> T {
    calls += 1
    return try await withCheckedThrowingContinuation { waiting.append($0) }
  }
  func resolve(_ value: T) { waiting.removeFirst().resume(returning: value) }
  func reject() { waiting.removeFirst().resume(throwing: Refused()) }
}

@MainActor @Suite(.serialized) struct QueryCacheTests {
  let cache = QueryCache.shared

  @Test func anOptimisticEditShowsAtOnceStaysWhenTheMutationSucceedsAndPendingListsTheInputsInFlight() async throws {
    cache.set(["q1", "post", "1"], ["likes": 1] as JSONValue)
    let like = Manual<String>()
    let mutation = Mutation(key: ["q1", "like"], optimistic: { (cache: QueryCache, _: String) in
      cache.update(["q1", "post", "1"]) { (_: JSONValue?) -> JSONValue? in ["likes": 2] }
    }) { (_: String) -> String in try await like.call() }
    let plain = Mutation(key: ["q1", "like"]) { (_: String) -> String in try await like.call() }
    let m1 = Task { try await mutation("1") }
    while like.calls < 1 { await Task.yield() }
    let m2 = Task { try await plain("2") }
    while like.calls < 2 { await Task.yield() }
    #expect(cache.pending(["q1", "like"]) as [String] == ["1", "2"])
    #expect(cache.get(["q1", "post", "1"]) as JSONValue? == ["likes": 2])
    #expect(mutation.isPending)
    like.resolve("ok")
    #expect(try await m1.value == "ok")
    #expect(!mutation.isPending)
    #expect(cache.pending(["q1", "like"]) as [String] == ["2"])
    #expect(cache.get(["q1", "post", "1"]) as JSONValue? == ["likes": 2])
    like.reject()
    await #expect(throws: Refused.self) { try await m2.value }
    #expect(plain.error is Refused)
    #expect(cache.pending(["q1", "like"]) as [String] == [])
  }

  @Test func updateAndSetByKeyAndAnEqualValueIsNoChange() {
    cache.remove(["q2"])
    cache.update(["q2", "list"]) { (list: [String]?) in (list ?? []) + ["a"] }
    cache.update(["q2", "list"]) { (list: [String]?) in (list ?? []) + ["b"] }
    #expect(cache.get(["q2", "list"]) as [String]? == ["a", "b"])
    cache.update(["q2", "list"]) { (_: [String]?) in nil }
    #expect(cache.get(["q2", "list"]) as [String]? == ["a", "b"])
    cache.set(["q2", "obj"], ["a": [1, 2], "b": ["c": true]] as JSONValue)
    let captured = cache.revision(["q2", "obj"])
    cache.set(["q2", "obj"], ["a": [1, 2], "b": ["c": true]] as JSONValue)
    #expect(cache.revision(["q2", "obj"]) == captured)
    cache.set(["q2", "obj"], ["a": [1, 3], "b": ["c": true]] as JSONValue)
    #expect(cache.revision(["q2", "obj"]) != captured)
    cache.remove(["q2", "obj"])
    #expect(cache.get(["q2", "obj"]) as JSONValue? == nil)
  }

  @Test func updateWhereChangesEveryMatchingKeyHoldingAValueAndAThrowRestoresThem() async {
    cache.remove(["design"])
    cache.set(["design", "u1", "a"], ["theme": "light", "bio": true] as JSONValue)
    cache.set(["design", "u1", "b"], ["theme": "light"] as JSONValue)
    cache.set(["design", "u2"], ["theme": "light"] as JSONValue)
    let merge: (String) -> (JSONValue) -> JSONValue? = { theme in
      { held in
        guard case .object(var fields) = held else { return nil }
        fields["theme"] = .string(theme)
        return .object(fields)
      }
    }
    let starts: (QueryKey) -> Bool = { key in key.count >= 2 && key[0] == "design" && key[1] == "u1" }
    // `none` from the change leaves every key alone.
    cache.update(where: starts) { (_: JSONValue) in nil }
    #expect(cache.get(["design", "u1", "a"]) as JSONValue? == ["theme": "light", "bio": true])
    cache.update(where: starts, merge("dark"))
    #expect(cache.get(["design", "u1", "a"]) as JSONValue? == ["theme": "dark", "bio": true])
    #expect(cache.get(["design", "u1", "b"]) as JSONValue? == ["theme": "dark"])
    #expect(cache.get(["design", "u2"]) as JSONValue? == ["theme": "light"])
    // In a mutation's optimistic edit, a throw restores every key it changed.
    let save = Mutation(key: ["save"], optimistic: { (cache: QueryCache, _: String) in cache.update(where: starts, merge("blue")) }) {
      (_: String) -> Int in throw Refused()
    }
    let seen = Task { await save.run("x") }
    #expect(await seen.value == nil)
    #expect(cache.get(["design", "u1", "a"]) as JSONValue? == ["theme": "dark", "bio": true])
    #expect(cache.get(["design", "u1", "b"]) as JSONValue? == ["theme": "dark"])
  }

  @Test func aMutationThatTellsThePersonKeepsItsOutcome() async {
    var told: [String] = []
    MutationNotices.show = { message, type in told.append("\(type): \(message)") }
    defer { MutationNotices.show = nil }
    let save = Mutation(success: "Saved", failure: "Couldn't save") { (n: Int) -> Int in
      if n < 0 { throw Refused() }
      return n * 2
    }
    #expect(await save.run(2) == 4)
    #expect(!save.isPending)
    #expect(await save.run(-1) == nil)
    #expect(save.error != nil)
    #expect(told == ["success: Saved", "error: Couldn't save"])
  }

  @Test func anOptimisticItemIsReconciledByTheServersAnswerAndAFailureKeepsItAsRollbackSays() async {
    cache.set(["outbox"], ["a"])
    var seen: [String] = []
    let send = Mutation(
      optimistic: { cache, local in cache.update(["outbox"]) { (ids: [String]?) in [local] + (ids ?? []) } },
      reconcile: { cache, sent, local in cache.update(["outbox"]) { (ids: [String]?) in (ids ?? []).map { $0 == local ? sent : $0 } } },
      rollback: { cache, _, local in cache.update(["outbox"]) { (ids: [String]?) in (ids ?? []).map { $0 == local ? "failed:\(local)" : $0 } } }
    ) { (local: String) -> String in
      let held: [String] = QueryCache.shared.get(["outbox"]) ?? []
      seen.append(held.joined(separator: ","))
      if local == "bad" { throw Refused() }
      return "server-\(local)"
    }
    #expect(await send.run("tmp") == "server-tmp")
    // The optimistic item is there while the call runs.
    #expect(seen == ["tmp,a"])
    #expect(cache.get(["outbox"]) as [String]? == ["server-tmp", "a"])
    #expect(await send.run("bad") == nil)
    #expect(cache.get(["outbox"]) as [String]? == ["failed:bad", "server-tmp", "a"])
    // Without `rollback:` a failure restores what the edit replaced.
    let plain = Mutation(optimistic: { cache, local in cache.update(["outbox"]) { (ids: [String]?) in [local] + (ids ?? []) } }) {
      (local: String) -> String in
      if !local.isEmpty { throw Refused() }
      return local
    }
    #expect(await plain.run("gone") == nil)
    #expect(cache.get(["outbox"]) as [String]? == ["failed:bad", "server-tmp", "a"])
  }
}
