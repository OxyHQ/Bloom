---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `Tab(...).badge(...)` on a `NavigationStack` whose routes are an enum with associated values no longer fails to compile on Kotlin ("type mismatch": a badge tab is a `Tab<Route.Notifications>`, which did not fit `List<Tab<Route>>`): the runtime's `Tab` is covariant in its route (`Tab<out T>`).
