---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Avatar(…).size(64)` and `AvatarGroup(…).size(56)`: an avatar's diameter past its rungs (`xs` 20 to `xl` 40), written out or
  computed (`.size(logoSize)`), as the kit's Avatar took any number. The checker refused a number there (B0502, B0201); the DOM,
  Compose and SwiftUI draw it at that diameter with the kit's letter (0.45 of the disc past 40: 29 on a 64 logo). SwiftUI's
  initials now follow the same scale under 40 (12 at 24, as the DOM and Compose; it drew 10).
