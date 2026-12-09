---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `AppShell` folds the sidebar to its `rail` from `lg` when the window cannot hold the expanded sidebar beside the panels, as the old kit's `capacityCollapsed`: narrower than `expandedNavWidth + mainWidth + contextWidth + 2 × compactGutter` (Mention's 260 + 620 + 350 + 16 = 1246) the column is the rail's (`railWidth`, 64), its collapse control held (announced disabled, no press), and the group stays centred on the rail's width. In a centered shell the main and context panels give up what is missing by their widths (608.5 and 343.5 at 1024), as the kit's panels do. The threshold is each shell's own sum of widths, so every app gets the rule with its own numbers; a shell without a `rail` never folds. Web (one media query per threshold) and Android (the window's width).
- A pinned panel card (`Card(…).pinned()`, `AppShell(presentation: .framed)`) beside a column that is not a card keeps no inline room of its own: the row's gap parts them (Mention's 0), and the gutter is the card's only toward the window's edge. Mention's main card is 620 at 361 in a 1440 window, touching the sidebar and the right rail, as the original (it was 604 at 369). The sidebar's column never shrinks.
- `AppShell`'s side columns are never scrollers of their own (`app-shell-sticky-column`, `app-shell-column`): the sidebar's column is the window's height and sticky, as the kit's `stickyRail`, and its destinations scroll in the sidebar's own room (`SidebarScrollArea`); a bounded cell is as tall as its row and what it holds scrolls itself. The wheel over a column reaches the page or that scroller.
- `Viewport.fits(width)`: whether the window is at least `width` points wide, observed like `wide` (a `min-width` media query on the web, the screen's width in dp on Android).
