---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
existing: unchanged
---

- `navigate("/posts/[id]", id: post.id, replace: true)` works on Android and iOS: a press that goes to the place, its `[name]`
  segments filled from the labelled arguments and the rest the query (the runtimes' `routeHref` and `navigateAddress`, ported from
  the DOM's). It passed `bloom check --platform android` and kotlinc stopped at "Unresolved reference 'navigate'".
- A builtin a native backend does not lower is reported by `bloom check --platform android|ios` instead of reaching kotlinc or swiftc:
  `all(…)`, `race(…)` and `catching { … }` on Android, `all(…)`, `race(…)` and `fail(e)` on iOS (each report names what does the same
  work and is drawn). A test reads every way the checker resolves a call from its enum and fails until a new one is classified for
  both backends.
