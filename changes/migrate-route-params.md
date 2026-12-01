---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate`: a route's `useLocalSearchParams()` is the route Screen's or Layout's own `let`s
  (the language reads them from the URL): `let { id }: { id: String } = useLocalSearchParams()` is
  `let id: String`, and a record of them (`let params: { … }`) is a `let` per field with
  `params.id` read as `id`. Only a `String`, an optional `String`, `Int`, `Double` or `Bool`; a
  param read any other way, a name another declaration takes, or a view that is not the route's
  keep the TS.
