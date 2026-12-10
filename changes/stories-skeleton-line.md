---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `StoriesTray`'s skeleton is as tall as the tray: each tile's name bar is a line of the name's font (`Skeleton("text").font(.xs)`, 16) rather than a fixed 10, so the posts under it no longer move 6 when the people arrive.
