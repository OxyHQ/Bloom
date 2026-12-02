---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- A struct's `let` whose default is a `Bool`, `String` (no interpolation) or number literal is
  fixed, as Swift's memberwise init leaves it out: `let paidSubscriptionsAvailable = false` is no
  longer given at construction (B0207), and its TS type is the literal
  (`readonly paidSubscriptionsAvailable: false`), so shared types match a TS contract's literal
  field. A derived `Codable` decoder does not read (nor check) it; the encoder writes it. A `var`,
  or a `let` with any other default, is given as before.
  A TS value taken as such a struct need not have the field: the struct is a copy that writes the
  literal, never the TS object passed through.
