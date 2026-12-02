---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TrustBadge(score)` (`@oxy.so/bloom-language/media`): Bloom's `TrustBadge`, the reputation
  check-seal beside a person's name, at the account's score (0 to 100), with
  `.size(xs | sm | md | lg)`. `.onPress()` makes it a button and `.label()` replaces its "Trust
  level N of 100" name. It needs `@oxy.so/bloom` 23.13.0,
  the first release with `@oxy.so/bloom/trust-badge`.
