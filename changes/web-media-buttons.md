---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- The video player's controls are all Bloom's Button (ADR 0015): the replay in the middle and the up-next play (its countdown ring the
  Button's decoration) are glass circles at `xl`, as the toolbar's glyph buttons are glass circles at `regular`; the media viewer's arrows and
  Share are glass Buttons too. Nothing over media draws its own black or white: `--media-canvas`, `--media-ink` and `--media-scrim`
  (`spec.glass.media`), on the web and Android alike.
