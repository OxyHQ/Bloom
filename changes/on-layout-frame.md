---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.onLayout`'s event is the view's frame too: `.onLayout { size in w = size.width }` (as the standard library's docs write it) reads `x`, `y`, `width` and `height` beside `e.nativeEvent.layout`, on the web (it read `undefined`) and on Android (it did not compile: Mention's story canvas and draw tool).
