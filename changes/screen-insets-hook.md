---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- `useScreenInsets()` from `@oxy.so/bloom/screen`: the room the screen's chrome takes over its
  content (`top`, `bottom`, each with the safe area under it), or `null` outside a `Screen`.
  Unlike `useScreen()`, it never throws.
