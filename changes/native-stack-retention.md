---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A `NavigationStack` on the DOM is a native stack: the screens under the one in front are kept as they were while they are covered (out of the layout, the accessibility tree and the focus order, their videos paused, claiming no colour or page flag), and Back (the toolbar's, the browser's) shows the covered screen exactly as it was left: the same nodes, no `.task` run again, nothing read again, no skeleton, where it was scrolled to before the page is painted, and the focus where it was. A screen that leaves the stack (Back, a replace, a reset) goes with what it drew. Each page of a tab bar is kept once shown, as a tab navigator keeps its tabs. Before, the stack drew only its front screen and built the one under it again on Back.
- `keepAlive(parent, className, made, build, inside?)` (`navigator.ts`) is that retention as one primitive, for the stack's screens and for any view that keeps a child alive while another is shown (a tabs screen's pages): `cover()`, `uncover()`, `dispose()`, `active`; a node another child takes while it is covered (a summary handed to every tab) is given back on `uncover()`.
- Android: `TabContent` keeps each tab composed once drawn instead of drawing it again (its state, its list's scroll, nothing run again), out of the layout and of `.onScreenFocus` while another tab is shown.
- `.onScreenFocus` runs each time a screen (or a kept child) is in front again, and its end when it is covered.
- A scroll restoration still waiting for a screen's content ends when a newer one of that screen starts or the screen is left.
- Android: `Navigation.kt` compiles again (a history snapshot read the foot's route through `buildList`'s receiver).
