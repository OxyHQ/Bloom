---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `push(href: "/post/42")` and `replace(href:)`: an app of expo-router's file routes moves to a
  path. TS calls the language router's `push` and `replace`, imported under names of the
  compiler's so a file's own `push` import stays its own; Kotlin moves the runtime navigator
  (`Environment.navigator`, read where the view draws), opening an `http(s)` URL with
  `Environment.openUri`. The standard library's `push(route)` of a `Routable` enum is unchanged:
  the label tells them apart, and a function of the file's own taking an `href:` wins. The DOM
  renderer reports it.
