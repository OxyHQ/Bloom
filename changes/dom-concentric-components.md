---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- The components' inner parts round by one concentric rule: a shape publishes `--bl-shape-radius` and `--bl-shape-inset` (its padding and border) and the part takes the difference. A segmented control's tab, a switch's thumb and a menu's item use it instead of a radius set by hand; a menu's item goes from 10px to 9px (16 less 6 of padding and 1 of border).
