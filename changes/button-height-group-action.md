---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A Button's height for its shape's corners is `--bl-btn-height` (it was `--bl-btn-h`, the palette's hover fill, which the size rule
  overwrote: a squircle or rounded Button lost its corners and a FAB beside the bottom bar its hover). An ActionBar in a ButtonGroup (a video
  page's like | downvote) is a segment of the island: no bleed past its rim, the group's height, its action the room a Button's label has.
- `FAB` is 62 whatever its shape (`--bl-control-fab`, the bottom bar's height) and rounded 17 by default (`.shape(.rounded)`, 27.4 % of
  the height, Mention's compose button), on the web and Android; a rounded Button's corner is that share (`--bl-btn-rounded`).
