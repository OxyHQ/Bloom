---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'ToolbarActions(roomSource: .ownWidth, joined: true, …)'
---

- `ToolbarActions` gains `roomSource` (`.ownWidth`: the row's own width), `joined` (one ButtonGroup with More at its end), `size`,
  `disabled`, `moreIcon` and `label`, for a row of commands that is not a top toolbar's. BloomUI's `FormattingToolbar` is built on it:
  one folding mechanism in BloomUI; its row, sizes, tooltips, toggles and More menu are as they were, and `splitFormattingActions` is
  `toolbarActionLayout`'s packing.
