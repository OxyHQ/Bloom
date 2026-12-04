---
package: '@oxy.so/bloom'
bump: patch
section: Performance
---

- Android paints the tint of an in-window backdrop directly and composites the progressive edge tint into one gradient. Separate-window sheets keep their live blur.
