---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@Environment(\.pathname) private var pathname`: the path of the route on screen (`/post/42`)
  as a `String`, drawn again when the route changes. TS reads the language router's
  `usePathname()` (expo-router's, a deck panel's own on the web), imported under a name of the
  compiler's so a file's own `usePathname` import stays its own; Kotlin reads the runtime's
  `Environment.pathname`, which the Kotlin runtime has yet to provide. The DOM renderer reports it.
