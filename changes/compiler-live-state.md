---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- React: a view's `@State` that an async function or a `Task` reads (or a view function those
  call) is read live, as SwiftUI and Kotlin read state. `user = found; await readPosts()` now has
  `readPosts` see `found`, and a `Task` started by a press reads what the press wrote, where before
  each read the value of the render that made its closure. Such a state is held by
  `useLiveState`, and functions, `Task`s, `.task` and async `.onChange` bodies read
  `x$live.current`. An `if let`/`guard let` of it takes a `const` of the value it read, and an
  updater (`setX((x) => …)`) still reads its own argument. The render reads its own copy, as before.
