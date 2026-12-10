---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.cutout(width:height:corner:…)`: a rounded box (a capsule without `corner`) cut out of the view beside the circle, on the DOM (an SVG rect excluded from a full mask layer, placed and scaled by custom properties) and Android (`drawRoundRect` with `BlendMode.Clear`); `diameter` is no longer required.
- A ZStack holding a cutout keeps its layers in their written order on the DOM (`.bl-z:has(.bl-cutout) > * { isolation: isolate }`): a mask makes a stacking context, which the browser painted after the layers in flow, so a story ring's masked gradient was drawn over its "LIVE" pill.
- BloomSocial's "LIVE" pill has a declared box (`STORY_LIVE_WIDTH` 28.5 by `STORY_LIVE_HEIGHT` 13, rounded 4) and its 2 gap is cut out of the ring and the picture (`STORY_LIVE_GAP`), not a border in the page's colour; same size and place.
