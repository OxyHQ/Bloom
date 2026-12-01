---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `ColorPreset(rawValue: s)`, and the same on any token type: the token `s` names, or `none`,
  as a raw-value enum's `init(rawValue:)` (a profile's preset read from an API). On TS it is `s`
  when it is one of the set's tokens; on Kotlin, `s.takeIf { it in setOf(…) }`. Calling a token
  type any other way is B0208.
