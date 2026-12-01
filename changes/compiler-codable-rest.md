---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@rest let extra: [String: JSONValue]` on a struct holds the object's other keys (Oxy's
  `UserNameResponse`, `{ first?: string; …; [key: string]: unknown }`). A `Codable` struct decodes
  the keys no other field is coded as into it, and encodes the named fields first, then the others,
  never over a named key. On TS the other keys are the object's own, as on the wire: the interface
  gains `readonly [key: string]: unknown`, a read of `extra` is the object less its named fields,
  a construction spreads it under them, and a TS value passed where the struct is expected keeps its
  other keys and needs no field for `extra`. On Kotlin it is a `Map` field. One per struct, a `let`
  of that type (B0832). The standard library adds `jsonRest` and `jsonObjectWithRest`.
