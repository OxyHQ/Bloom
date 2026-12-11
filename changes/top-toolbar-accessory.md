---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TopToolbar(title).accessory { … }`: a row under the bar's row, across the bar (a page's tabs), drawn by the DOM and Android as the
  old kit's `accessory`: part of the bar (its edge, veil, border and docked fill cover it, it stays with the bar as the screen scrolls,
  and the content starts under it), 12 in from each side and 12 above the bar's foot, its top 8 below the row's controls. A toolbar
  whose only content is its accessory is not empty. iOS does not draw it yet.
