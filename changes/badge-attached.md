---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `view.badge(Badge(…))` is drawn on Android and iOS: the badge on the corner its `.placement` names (the top right by default), its
  edges 4 past the view's, physical corners whatever the direction, as the kit's attached badge; the view keeps its size and place and
  the badge takes no room. Android draws the runtime's `BloomBadged` (the badge's corner read from its node, `Badge(placement:)`), iOS
  `bloomBadge(_:)` (an overlay at the corner, `Badge.placement(_:)`). Before, Compose reported "the runtime has no `bloomBadge`".
