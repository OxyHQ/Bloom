---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- On native, a content `Button` grows with its label at a large system font scale instead of clipping it: its height is its size's at the default scale and its label's scaled line box plus 8pt once that is taller (an `md` button's 20pt line outgrew its 36pt box at a 1.8 scale). It stays a fixed height, so a row's `alignItems: 'stretch'` never stretches it. A floating control, a floating group's members and a square icon button keep their height, and their label's scale is capped where its line box would leave the box. The font scale is read alone (`useFontScale`), so a rotation or a window resize re-renders no button.
