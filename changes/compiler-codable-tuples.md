---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A `Codable` struct's tuple field (`coordinates: (lng: Double, lat: Double)`, GeoJSON's
  `[lng, lat]`) is a JSON array of its items, in order, and TS's `readonly [number, number]`; the
  labels are Bloom's alone. Tuples of 2 to 4 items are coded, as a field or inside `[T]`, `T?` or
  `[String: T]` (the standard library's new `decodeTuple2` … `tuple4Encoder`), on TS and Kotlin.
  An array of another length is a `DecodingError` ("expected an array of 2, found an array of 3"),
  and an item's error names it (`GeoPoint.coordinates[1]`).
- Kotlin: another module's static function passed as a value (the standard library's
  `Double.decode` a derived `Codable` hands to `decodeTuple2`, `Optional.decode`, `Array.decode`) is
  a function reference (`::Double__decode`), which kotlinc requires.
