---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomUI's `AppShell(topBar:)` (the kit's `topBar`): a toolbar across the window above the sidebar and the panels from `md` (768),
  the page's first row, as wide as the window, in flow: the page scrolls it away with the rest, and nothing is pinned or stacked over
  the columns. Below `md` it is not drawn (the screens' toolbars hold what it holds). Its height, padding and the line under it are
  the view's own. Accounts' toolbar (its mark, Ask Alia and the account control over the sidebar and the page) is the first. A shell
  without one is drawn exactly as before. The web shows it by a media query, Android and SwiftUI by the window's width.
