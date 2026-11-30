---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime (`/dom`) draws a menu as Bloom's web `DropdownMenu` does: `Menu`, `Item` and
  `Section`, with `.icon`, `.iconSize`, `.iconForeground`, `.destructive`, `.disabled`, `.checked`,
  `.keepOpen`, `.tag`, `.selection`, `.title`, `.label`, `.testID` and `.presented`, a `Divider`
  as the menu's line, and the ARIA menu button's keys, dismissal and focus return. Its panel is a
  new shared anchored surface (`floating.ts`, Bloom's `FloatingPanel`), which the select's list now
  opens in too; only the innermost open panel takes Escape and Tab, and a panel opened again
  during its exit stays. Measured in Chrome against the React path on the bench's Menus screen:
  the panel, every row, title, line and glyph at 0px, the paints equal in light and dark
  (`verify-menu.mjs`, 110 checks).
