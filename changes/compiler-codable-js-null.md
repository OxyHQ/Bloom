---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A `Codable` struct's `@jsNull` field (`@jsNull let deletedAt: Date?`, TS's `Date | null`) is
  `null` on the wire: its derived encoder writes `none` as `null` rather than leaving the key out
  (the standard library's new `Optional.encodeNull`), and `null` or an absent key decodes as `none`.
  The encoder reads the field's TS `null` as `none` first, so the emitted TS type-checks.
- Kotlin: another module's static function passed as a value (the standard library's
  `Double.decode` a derived `Codable` hands to `Optional.decode`) is a function reference
  (`::Double__decode`), which kotlinc requires.
