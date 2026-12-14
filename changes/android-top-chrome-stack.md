---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
existing: changed
approved: "the owner, 2026-12-14 (ADR 0020): one top chrome stack per screen, the same on the web, Android and iOS"
---

- Android: a screen's top chrome is one stack (ADR 0020, `ChromeStack.kt`, held to `runtime/conformance/chrome-stack.cases`). The top
  toolbar's fill, edge and dock, a pinned row's own fill and the "N new posts" line come from it. The toolbar is transparent at rest, even
  with a strip resting at its foot, and filled once posts go under the strip. A tab kept behind the one in front never speaks for the
  screen, so the toolbar no longer stays transparent over the posts of the tab in front. Home's strip folded by its `Collapsible` leaves the
  toolbar transparent at the top and showing its edge when scrolled, never the opaque fill. A pull drawn by the toolbar's own view
  (`onPull`) grows the toolbar's band, and the list's content moves down with it.
- Android: in a sheet that holds a screen with its own top toolbar, the sheet's grabber is the first row of the toolbar's band. The grabber,
  the toolbar's row and the rows stuck under it have one fill and one edge, and the edge's fade starts at the chrome's foot, not under the
  grabber. A sheet with no toolbar keeps the grabber as its own first row.
