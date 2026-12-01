---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- `useScreenContext()` from `@oxy.so/bloom/screen`: the `Screen` around a point, or `null` outside
  one (a sheet's content), where `useScreen()` throws. The language's `ScrollView` reads it to
  scroll outside a `Screen`.
