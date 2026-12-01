---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- A struct's `var` tuple field is a mutable TS tuple (`coordinates: [lng: number, lat: number]`),
  and so is a tuple inside a `var`'s list or optional (`route: [number, number][]`), as a `var`'s
  list already is a mutable `T[]`: a TS contract's `[number, number]` takes a Bloom struct's value.
  A `let`'s stays `readonly`. Bloom's own construction, copies and in-place changes (`route.append`)
  cast to it where they write the field.
