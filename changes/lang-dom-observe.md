---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `$observe(make)`, what a view's `@Query`, `@SelectedQuery`, `@PagedQuery` and
  `QuerySpec` lower to on the DOM (the compiler's lowering is its own PR): `make(prev, onChange)`
  returns the standard library's observation (`QueryObservation`: `state()`, `dispose()`), made
  now and made again, with the current one as `prev`, when what it reads changes; one returned in
  `prev`'s place is kept (`reusing:`), a new one replaces it and the old one is disposed. Its
  `onChange` makes each reader read `state()` again; the view going away disposes it.
