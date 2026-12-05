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
- The shell docks its sidebar from 768px (it was 1024px), and the bottom tab bar of a `NavigationStack` inside it is for the compact width only:
  docked, the sidebar is the navigation and the card takes the space the bar left.
- A view's own function that returns a view subscribes the view to the `@Observable` models it reads, so a sidebar built at load shows
  what arrives later.
- A bare tab bar floats over its screen, so the screen's underlay reaches the bottom edge, and what sits at the bottom of a screen keeps
  clear of it; the drawer's card carries a shadow while it is slid over the sidebar.
- The welcome deck's open card has the ornament over the title and a small outline action pill (the web's `alia-welcome`).
