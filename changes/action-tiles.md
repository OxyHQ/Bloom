---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'ActionTile(accessibilityLabel:fillsColumn:)'
---

- BloomUI's `ActionTile` accepts `accessibilityLabel` for a more descriptive spoken name
  and `fillsColumn: true` to take its grid column's width. By default the button keeps
  the caption as its accessible name and the tile stays 72 points wide.
