---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's scrollbar: every scroller gets a thin bar in the theme's `textTertiary` (`scrollbar-width: thin` and `scrollbar-color` under `:where(*)`, light and dark through `light-dark()`), with `::-webkit-scrollbar` only for a Safari that lacks `scrollbar-color`, and none on a touch screen. CSS alone: no script measures or draws a bar. `.scrollbar(.never | .hover | .always)` is the `data-scrollbar` attribute on `ScrollArea` and now on `VirtualList` too ([docs/web-scrollbar.md](../docs/web-scrollbar.md)).
