---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- Actors on TS are serialised and re-entrant at `await`, as Swift's are and as Kotlin's now
  are (the owner's ruling). An actor's calls start one at a time in call order, and an `async`
  method no longer holds the actor across an `await`: a call made meanwhile runs while it
  waits.
  - Five concurrent `refresh()` calls refresh five times on every backend. Swift's idiom of a
    stored in-flight `Task` that later callers await refreshes once.
  - A call back into the actor during an `await` no longer deadlocks.
  - `test/actor-reentrancy.test.ts` holds the conformance traces (`ActorReentrancy.bloom`)
    that the Kotlin and Swift backends compare against.
