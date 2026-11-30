---
package: '@oxy.so/bloom'
bump: major
section: Breaking
---

- `TrustBadge` takes `score` (a percentage, 0 to 100, computed by Oxy) in place of the discrete
  `level` (0 to 4). The colour now blends continuously from the theme grey at 1 to the verified
  blue `#0095F6` at 100, score 0 still renders nothing, and the badge has one shape (the solid seal
  inside a ring) instead of a step per level. The `TrustLevel` type is gone, and the accessible
  name reads "Trust level N of 100" (`TRUST_BADGE_MESSAGES.score`, replacing `.level`).
