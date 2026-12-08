---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `m$mask`: a `LinearGradient` as the view's `mask-image`, its frame and offset as `mask-size` and `mask-position`, which
  `.bl-animated` transitions. `LinearGradient(stops:)` draws each `Gradient.Stop` at its own location (it drew the
  colours evenly spaced).
