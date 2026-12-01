---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `toast(m)`, `toast.error(m)` and the other typed toasts hand Bloom only the arguments they were
  given: an absent options argument is no longer passed on as `undefined`, so an app's mock of
  `@oxy.so/bloom/toast` sees `toast.error(m)` called with `m` alone.
