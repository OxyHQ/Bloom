---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `DeferredAfter({ after, fallback, children })` (`/core`): React's `Suspense` that also waits for
  `after()`'s promise to settle (a rejection too), calling `after` once per mount. What bloomc
  emits for `Deferred(after:)`.
