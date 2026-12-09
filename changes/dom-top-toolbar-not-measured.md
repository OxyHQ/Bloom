---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- A top toolbar's row is exactly one row (56), so the room it reserves over the content, `--bl-reading-top`, is the CSS token (the row plus the inset it pads by) and nothing measures the bar with a `ResizeObserver` any more; an app's own view used as the bar (`presentation(.content)`) is the one toolbar that is as tall as it is, and it still publishes its height.
