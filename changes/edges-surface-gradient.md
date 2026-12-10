---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A toolbar's scroll edge is a plain gradient of the surface it sits on (`--bl-edge-fade`: the scope's surface, else the page's
  background, whole at the covered edge and gone at the reading edge), on the web and on Android: no blur, no backdrop, no mask of a
  blur. The lengths (48 at the top inside the toolbar's box, 72 above a bottom toolbar), the smoothstep and the `auto`, `always`,
  `softToolbar` and `none` edges are as they were; `auto` still arrives with the first 20 px of the scroll. Removed:
  `--bl-progressive-edge-radius`, `--bl-progressive-edge-mask`, Android's `ProgressiveScreenEdge` and its blur strip.
