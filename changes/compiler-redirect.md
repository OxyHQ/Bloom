---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Redirect(to: href)`: a view that draws nothing and, when it appears, replaces the route on
  screen with the path (expo-router's `<Redirect href>`). TS draws the language router's
  `Redirect` (a deck panel's own on the web), imported under a name of the compiler's so a file's
  own `Redirect` import stays its own (and is what `Redirect` names there); Kotlin replaces the
  route from a `LaunchedEffect(Unit)` through the runtime's `Environment.navigator`, which the
  Kotlin runtime has yet to provide. A call without one `to:` is B0207; the DOM renderer reports it.
