---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@PagedQuery(nextPage:)` gets the page params, as TanStack Query's `getNextPageParam` does:
  `(lastPage, pages, lastPageParam, pageParams) -> P?`, so a cursor already read can end the pages.
  A closure that takes only the first two (`{ last, _ in last.next }`) still fits.
