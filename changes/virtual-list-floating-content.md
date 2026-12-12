---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `VirtualList(…).floatingContent(view)`: a view over the rows, held under the screen's top toolbar whatever the scroll (and under a row the list pins there), centred, as X's and the original Mention's "N new posts" pill. It is no row: it takes no room, paints nothing of its own and does not dock the toolbar, so only the view's own surface shows. A pinned row (`.stickyIndices`) is a strip that paints the surface and docks the toolbar; a pill put there drew a bar across the screen. The web holds it on a sticky line 0 high where the rows start (`.bl-vlist-floating`, under `--bl-chrome-top` and the pinned rows' height); Android hangs it over the lazy list at the toolbar's foot, lowered by a docked sticky row, read when it is placed; iOS overlays it at the top of the list's safe area.
