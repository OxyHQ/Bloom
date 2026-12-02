---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A route file's screen or layout reads its props from its URL: `let id: String` in
  `app/p/[id].bloom` is the route's `id` (`""` when absent), and an optional or defaulted
  `String`, `Int`, `Double` or `Bool` is read only when the URL holds a valid one. The route
  default-exports `routeParams(Screen, kinds)`; outside a route a screen's props stay its
  caller's. A route's `Int`, `Double` or `Bool` with no default and no `?` is B0708.
