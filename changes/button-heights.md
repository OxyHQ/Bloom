---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a `ButtonGroup`'s island and a floating toolbar's button stand as high as a regular Button (44 on a touch screen, one table,
  `buttonRung`), so a text Button beside a group is no taller than it (Mention's profile: Edit Profile beside Insights, Settings and
  "…" was 44 against 36); a bottom toolbar's search plate keeps 36. The web and iOS already drew 44.
- `FollowButton`'s sizes are the Button's three on every platform: `sm` compact, `md` regular, `lg` large (they were the older 32, 36,
  44 rungs), so a Follow stands as high as the Buttons beside it.
- Robolectric (`LayoutBoundsTest`) and SwiftUI tests: a text Button and an icon Button of one size are one height at each of the three
  sizes, and a group is as high as a regular Button beside it.
