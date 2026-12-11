---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- BloomUI's `TreeSection` (`import Sidebar`), a labelled section of the sidebar's tree ported from the kit's `SidebarTreeSection`, drawn
  by the web, Android and iOS from one `.bloom` source: its heading (a disclosure when `collapsible`, its `actions` at its end), its
  status (`loading`, `error`, `emptyLabel`), and its rows (`TreeItem`: a glyph or a `leading` view, a label over its `description`, a
  `meta` chip, `actions`, an `href`), one step denser than the sidebar's rows (`sidebarTreeMetrics`), each opening into its
  `children` 16 further in under a disclosure lane every row keeps once one nests, open by `expanded` (the app's with
  `onExpandedChange`). `actionsOnHover` (a row's or the heading's) shows the actions while the pointer is over it or the keyboard is
  in it, on a window with a fine pointer; on a touch screen they always show. The spec's `TreeSection`, `TreeFolder` and `TreeItem`
  nodes, which no runtime drew, stay the embedded language's; an app that imports `Sidebar` gets BloomUI's. Docs:
  `docs/sidebar-tree.mdx` (with Sidebar's team switcher).
