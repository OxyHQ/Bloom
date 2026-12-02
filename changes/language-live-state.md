---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `useLiveState(initial)`: React's `useState` with the state's live value beside it
  (`[value, set, live]`). The setter writes both, and an updater function is applied to the live
  value. It is what the compiler holds a `@State` in when an async function or a `Task` reads it.
