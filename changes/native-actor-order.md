---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: an actor's calls run in the order they were made, as on TS. An idle actor starts its
  serial executor after its caller's turn ends, so three `async let`s queue before the first one
  runs, and a call that yields goes behind them. Under load, the first call used to run and yield
  before the others were queued, and the actor-reentrancy traces changed with the runner.
