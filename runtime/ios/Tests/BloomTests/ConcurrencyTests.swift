import Foundation
import Testing
@testable import Bloom

private struct Boom: Error, Equatable {}

@MainActor private final class MainActorCount {
  var count = 0
}

@Suite struct Concurrency {
  @MainActor @Test func anAsyncDefaultRunsOnceOnlyForAnAbsentValue() async throws {
    let counter = MainActorCount()
    func lookup() async throws -> String {
      counter.count += 1
      return "new"
    }
    let empty: String? = nil
    let known: String? = ""
    let cached: String? = await bloomCoalesce(known) { try? await lookup() }
    #expect(cached == "")
    #expect(counter.count == 0)
    let loaded: String? = await bloomCoalesce(empty) { try? await lookup() }
    #expect(loaded == "new")
    #expect(counter.count == 1)
    let required: String = try await bloomCoalesce(empty) { try await lookup() }
    #expect(required == "new")
    #expect(counter.count == 2)
    await #expect(throws: Boom.self) {
      let _: String = try await bloomCoalesce(empty) { throw Boom() }
    }
  }

  @Test func runGivesTheTaskItsSignal() async throws {
    let started = TaskSignal()
    let task = Task.run { signal in
      started.cancel()
      try await sleep(for: .seconds(10), cancellation: signal)
      return 1
    }
    while !started.aborted { await Task.yield() }
    task.cancel()
    #expect(task.isCancelled)
    await #expect(throws: CancellationError.self) { try await task.value() }
  }

  @Test func valueIsTheResult() async throws {
    let task = Task.run { _ in 41 + 1 }
    #expect(try await task.value() == 42)
  }

  /// A closure that holds a callback it was given starts a task that calls it, as Gemies' `VoiceClock.after` does (Xcode's Swift
  /// refused it while `work` was `sending`).
  @Test func runTakesAClosureHoldingItsCallersCallback() async throws {
    let fired = Locked(false)
    let after: (Int, @escaping () -> Void) -> () -> Void = { ms, fire in
      let timer = Task.run { signal in
        try await sleep(for: .milliseconds(Double(ms)), cancellation: signal)
        fire()
      }
      return { timer.cancel() }
    }
    _ = after(1) { fired.withLock { $0 = true } }
    while !fired.withLock({ $0 }) { try await Task.sleep(for: .milliseconds(1)) }
    #expect(fired.withLock { $0 })
  }

  /// Work started on the main actor is the main actor's: it reads and writes what the main actor holds (it would not compile were it
  /// not).
  @Test @MainActor func runOnTheMainActorIsTheMainActors() async throws {
    let held = MainActorCount()
    let task = Task.run { _ in
      held.count += 1
      return held.count
    }
    #expect(try await task.value() == 1)
    #expect(held.count == 1)
  }

  /// A handler kept by the main actor can be called again after the deadline-bound work.
  /// Making the closure `sending` without actor inheritance wrongly rejected this capture.
  @Test @MainActor func timeoutKeepsTheCallersHandlerOnTheMainActor() async throws {
    let held = MainActorCount()
    let handlers: [() -> Void] = [{
      MainActor.preconditionIsolated()
      held.count += 1
    }]
    for handler in handlers {
      try await withTimeout(.seconds(5)) { _ in
        await Task.yield()
        handler()
      }
    }
    handlers[0]()
    #expect(held.count == 2)
  }

  @Test func timeoutKeepsAnActorsIsolation() async throws {
    actor Counter {
      var count = 0
      func bump() async throws -> Int {
        try await withTimeout(.seconds(5)) { _ in
          self.count += 1
          return self.count
        }
      }
    }
    #expect(try await Counter().bump() == 1)
  }

  @Test func timeoutForwardsCallerCancellation() async throws {
    let (started, report) = AsyncStream<TaskSignal>.makeStream()
    let caller = Task {
      try await withTimeout(.seconds(5)) { signal in
        report.yield(signal)
        await Task.cancellation
        return 1
      }
    }
    var iterator = started.makeAsyncIterator()
    let signal = try #require(await iterator.next())
    caller.cancel()
    await #expect(throws: CancellationError.self) { try await caller.value }
    #expect(signal.aborted)
  }

  @Test func timeoutDropsLateWorkWithoutWaitingForIt() async throws {
    // Awaiting an independent task ignores the worker's cancellation. A finite fallback
    // lets this test fail even if a regression makes the caller wait for that task.
    let gate = Task { try? await Task.sleep(for: .seconds(5)) }
    let (events, report) = AsyncStream<Bool>.makeStream()
    let duration = Duration.milliseconds(50)
    await #expect(throws: TimeoutError(duration: duration)) {
      try await withTimeout(duration) { signal in
        _ = await gate.value
        report.yield(Task.isCancelled && signal.aborted && gate.isCancelled)
        return "late"
      }
    }
    gate.cancel()
    var iterator = events.makeAsyncIterator()
    #expect(await iterator.next() == true)
  }

  /// `await Task.cancellation` returns once the task is cancelled, and its `defer` runs then
  /// (React's effect cleanup); a task cancelled before it waits returns at once.
  @Test func cancellationReturnsWhenTheTaskIsCancelled() async throws {
    let stopped = Locked(false)
    let task = Task {
      defer { stopped.withLock { $0 = true } }
      await Task.cancellation
    }
    try await Task.sleep(for: .milliseconds(20))
    #expect(!stopped.withLock { $0 })
    task.cancel()
    await task.value
    #expect(stopped.withLock { $0 })
    let early = Task {
      withUnsafeCurrentTask { $0?.cancel() }
      await Task.cancellation
      return true
    }
    #expect(await early.value)
  }

  @Test func sleepStopsWhenItsSignalFires() async throws {
    let signal = TaskSignal()
    // The cancellation result proves the sleeper did not reach its deadline. How long the
    // test task waits for the executor to resume is unrelated to that contract.
    let waiter = Task { try await sleep(for: .seconds(60), cancellation: signal) }
    try await Task.sleep(for: .milliseconds(20))
    signal.cancel()
    await #expect(throws: CancellationError.self) { try await waiter.value }
    try await sleep(for: .milliseconds(1))
    try await sleep(for: .milliseconds(-5))
  }

  @Test func signalRunsHandlersOnce() {
    let signal = TaskSignal()
    let count = Locked(0)
    let off = signal.onCancel { count.withLock { $0 += 1 } }
    let removed = signal.onCancel { count.withLock { $0 += 100 } }
    removed()
    signal.cancel()
    signal.cancel()
    off()
    signal.onCancel { count.withLock { $0 += 10 } }
    #expect(count.withLock { $0 } == 11)
  }

  @Test func groupGathersInOrder() async throws {
    let group = BloomTaskGroup<Int>.map([30, 10, 20]) { ms in
      try await sleep(for: .milliseconds(Double(ms)))
      return ms
    }
    #expect(try await group.values() == [30, 10, 20])
    let started = BloomTaskGroup<String>.start([{ _ in "a" }, { _ in "b" }])
    #expect(try await started.values() == ["a", "b"])
  }

  @Test func groupThrowsTheFirstFailureAndCancelsTheRest() async {
    let slowCancelled = Locked(false)
    let group = BloomTaskGroup<Int>.start([
      { signal in
        do {
          try await sleep(for: .seconds(5), cancellation: signal)
        } catch {
          slowCancelled.withLock { $0 = true }
          throw error
        }
        return 1
      },
      { _ in throw Boom() },
    ])
    await #expect(throws: Boom.self) { try await group.values() }
    for _ in 0..<200 where !slowCancelled.withLock({ $0 }) { try? await Task.sleep(for: .milliseconds(5)) }
    #expect(slowCancelled.withLock { $0 })
  }

  @Test func streamBroadcasts() async {
    let stream = BloomAsyncStream<Int>.make()
    let a = Locked([Int]())
    let b = Locked([Int]())
    let finished = Locked(0)
    let offA = stream.subscribe({ v in a.withLock { $0.append(v) } }, onFinish: { finished.withLock { $0 += 1 } })
    stream.subscribe({ v in b.withLock { $0.append(v) } }, onFinish: { finished.withLock { $0 += 1 } })
    stream.yield(1)
    offA()
    stream.yield(2)
    stream.finish()
    stream.yield(3)
    stream.subscribe({ _ in }, onFinish: { finished.withLock { $0 += 1 } })
    #expect(a.withLock { $0 } == [1])
    #expect(b.withLock { $0 } == [1, 2])
    #expect(finished.withLock { $0 } == 2)

    let s2 = BloomAsyncStream<String>()
    let reader = Task { () -> [String] in
      var out: [String] = []
      for await x in s2.values { out.append(x) }
      return out
    }
    try? await Task.sleep(for: .milliseconds(20))
    s2.yield("x")
    s2.yield("y")
    s2.finish()
    #expect(await reader.value == ["x", "y"])
  }

  @Test func actorHelpersRunTheWork() async throws {
    actor Counter {
      var n = 0
      func bump() async -> Int {
        await actorIsolated(self) {
          n += 1
          return n
        }
      }
    }
    let c = Counter()
    #expect(await c.bump() == 1)
    #expect(await actorIsolatedAsync(c) { await c.bump() } == 2)
    await #expect(throws: Boom.self) { try await actorIsolatedThrowing(c) { throw Boom() } }
    #expect(try await actorIsolatedAsyncThrowing(c) { 7 } == 7)
  }

  @Test func cancellationIsRecognised() {
    #expect(isCancelled(CancellationError()))
    #expect(isCancelled(URLError(.cancelled)))
    #expect(!isCancelled(Boom()))
  }
}
