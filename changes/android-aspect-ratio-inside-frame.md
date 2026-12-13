---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android sizes `Image(url).frame(width: share).aspectRatio(r)` to `share` wide and as tall as `r` makes it, as the web and iOS
  do: a view's `.aspectRatio` is now drawn inside its `.frame`s whichever is written last, so the frame sizes the box and the
  ratio gives the side it leaves open. Written after the frame, the ratio was outside it in Compose, took the parent's whole
  width and handed the frame a size it could not change (a film's title logo spanned its whole card).
