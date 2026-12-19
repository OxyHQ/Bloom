---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`.scale(…).anchor(…)`'
---

- Android: `.anchor(…)` is the point a view's `.scale` is about, as its `.rotation` already was (`bloomScale(…, anchor)`), and under
  a timing or a `.keyframes` track the motion's layer scales and turns about it (`bloomMotion(origin:)`): a chat bubble's arrival
  grows from its corner, as on the web. The modifier-coverage probe writes `.anchor` after a `.scale`, its only meaning.
