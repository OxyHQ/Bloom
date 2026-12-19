---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `Avatar(…).live()` and `.liveBadge(…)` on the DOM (`.bl-avatar-live`, `.bl-avatar-live-pill`): the live ring in the error colour
  inside the disc's edge and the LIVE pill hanging from its foot, as on Android and iOS. Before, `.live()` was B0960 and `.liveBadge`
  did nothing.
- `Divider().axis(.vertical | .horizontal)` on the DOM: the line's own direction over its stack's (`data-axis`), as Android's.
