---
package: '@oxy.so/bloom-data'
bump: minor
section: Added
---

- `PagedQueryObserver`'s `nextPage` gets TanStack Query's `getNextPageParam` arguments: the last
  page, every page, the last page's param and every page's param. A function that takes only the
  first two still fits.
