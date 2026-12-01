---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a `Task { }` in a plain function (no view around it) launches on the runtime's
  `bloomDetachedTasks` scope, fired and forgotten as on TypeScript, instead of a `scope` that only a
  view declares; inside a view it stays on the view's `rememberCoroutineScope()`.
