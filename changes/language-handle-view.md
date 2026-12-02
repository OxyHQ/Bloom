---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `handleView(body, equal?)`: a view with a handle, what the compiler emits for a view with
  `public func`s or a forwarded ref. Its body takes the ref a caller's `.ref(r)` passes as its
  second argument (`forwardRef`), memoised as `view()`'s. `Node.ref()` is generic over what the
  ref holds, and on such a view hands the ref to its component as React's `ref`.
