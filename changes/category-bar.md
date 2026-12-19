---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'import CategoryBar'
---

- BloomUI's `CategoryBar` (`import CategoryBar`): categories as glyphs over labels in a strip that scrolls sideways, one chosen through a
  binding, a trailing view pinned after it; a tablist whose arrows choose the item they reach. Ported from the kit's component onto
  `ChipRow`. The web's previous and next buttons over the fades are pending a scroll-edge API.
