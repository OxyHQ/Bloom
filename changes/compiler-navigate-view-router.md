---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- On React, a view that holds a `navigate(…)` emits `const bloom$router = useNavigator();` once, and
  each `navigate` in it (its handlers' too) is passed that router. A view with a called
  `navigate(…)()` is a component, not drawn inline. A view whose `navigate`s are only press values
  stays inline, with no hook. The DOM and Kotlin are unchanged.
