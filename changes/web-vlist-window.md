---
package: '@oxy.so/bloom-language'
bump: minor
section: Performance
---

- `VirtualList` keeps what it draws only for the rows near the screen: a row two screens away gives its content back (its nodes, listeners and computations) and holds the height the browser's observer reported, and draws again when it comes near, a few rows a frame, in the flow of the document (no scroller of its own). A page of rows the app read lands over frames instead of one long task; a row or two (a chat's new message) still draws before the frame, and so do the list's first rows, a pinned row and one holding the focus.
