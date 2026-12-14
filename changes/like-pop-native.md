---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-14: restore the like animation'
---

- An engagement action's pop (`Action(…).popOnActivate()`) stops at rest on Android and iOS when the action turns off while it
  plays (an unlike, or a like the server refused and the write rolled back): Android's glyph stayed scaled with its ring drawn,
  as the change cancelled the pop half way. The pop and the count's roll play on the motion tokens (`EngagementMotion`, generated
  from `spec.motion.pop`, `spec.motion.roll` and the scale's `dip` and `swell`), and never with the system's animations off
  (Android) or under Reduce Motion (iOS).
