---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- On the DOM the stylesheet asks no `:has()` of the structure the runtime built: a ZStack around one screen, a stack with a Spacer, a child that grows or is the column's width, a stack above a scroller, the root's view and its host, an open drawer, an EmptyState's hidden text, a bare tab bar, an empty command list and a dialog's title over its message are classes the runtime sets after the build (`marks.ts`). A `:has()` over an inline style or `hidden` made every animation frame and every row restyle the whole document: on the Pixel, Mention's idle feed went from 300 ms of style in 5 s (25,900 elements restyled) to 60 ms (about 490), and three touch flings from 830 ms of style to 330 ms (p95 frame 33 ms to 25 ms); the pages are drawn the same, box for box. A screen's toolbar writes `data-toolbar` only when it changes.
