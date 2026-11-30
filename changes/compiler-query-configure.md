---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `QueryCache.shared.configure(staleTime:gcTime:retry:retryIf:refetchOnFocus:)`: the app's defaults
  for every key's readers (react-query's `defaultOptions.queries`), set once as it starts.
- An `@PagedQuery` with no declared page type takes it from its fetch, so `nextPage:`'s `lastPage`
  reads the page's fields (Mention's `getNextPageParam`).
