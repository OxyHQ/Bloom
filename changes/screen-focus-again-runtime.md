---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `watchScreenFocus(fn, initial)`: the focus of the screen the current view is drawn in, watched until the returned end, for
  what a view builds that is no effect of its own (a keyed query's `refetchOnScreenFocus`). `$screenFocus(fn, false)` is
  `.onScreenFocus(initial: false)`: the first focus skipped, the body each time the screen is in front again.
