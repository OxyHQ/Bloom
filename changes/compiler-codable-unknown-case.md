---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@unknownCase(other)` on a `String`-raw `Codable` enum: a string the enum does not list decodes
  as `.other`, logged once per value (`Logger` `.debug`, category `"codable"`), so a value a newer
  server sends no longer fails the whole object. Encoding `.other` throws an `EncodingError` (new in
  the standard library, beside `encodingFailure`), since it has no value of its own. The case must
  exist, have no payload and share no other case's raw value (B0833); TS's type is still the union
  of the raw values. On Kotlin the standard library's JSON now brings `Logger` with it.
- Kotlin: a raw-valued enum (`enum Kind: String`, `: Int`) is coded by its raw value, as on TS
  (`case quote = "quote_post"` was coded as `"quote"`): its class is `BloomRawValued`, which the
  JSON runtime reads. The JVM now runs a `Codable` program (`tests/jvm/codable`) against the TS
  test's values.
