---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `QRCodeView`'s finder corners compile on Android again: the smallest rung is written as the corner scale's `"2xs"` (as
  `ThreadRows` writes it), which Compose's `Corner` names; `.xxs` as a function's returned `Corner` was emitted as `Corner.xxs`,
  which it has not, and stopped every app's Android build.
