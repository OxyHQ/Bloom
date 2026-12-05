---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- The DOM's reveal drawer draws the web's panel layout: the page in the sidebar's colour, the content a rounded card (24px, 12px
  margin) in a lighter fill, docked beside the 260px sidebar from 1024px and sliding over it below, the tab bar inside the card.
- A scroll region fills its column, and a stack holding a view that fills the width or grows fills its column (a sidebar's rows and the
  three buttons under its title now take its width).
- A glass button that asks for `.size(.lg)` is the large button (44), so a row of glass and solid large buttons is one height.
