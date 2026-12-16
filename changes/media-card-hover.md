---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `.mediaCardHover()`: a media card's hover, as YouTube's on the desktop ([interaction states](../docs/interaction-states.mdx#a-media-card)).
  Under a mouse, a soft fill in the theme's `muted` appears behind the whole card (its picture, title and lines). It bleeds 8 past
  the card's box on every side as the card's own outline, so nothing in the card moves. Its corner is the card's plus the bleed
  (concentric), and it fades on the `fade` motion. The picture is never tinted, and a `MediaCard`'s preview still plays under the
  pointer. A finger hovers nothing and the keyboard's ring wins. The web only: Android and SwiftUI compile it and draw none.
