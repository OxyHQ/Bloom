---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android: a trailing closure takes the arity of the parameter it fills. `@PagedQuery(key:, initialPage:, nextPage:) var x: Page =
  { page, signal in … }` was written as `fetch = { page, signal, _, _ -> … }` (the four parameters of `nextPage`, the first
  function-typed parameter past the arguments), which kotlinc cannot type ("Cannot infer type for this parameter"); it is
  `{ page, signal -> … }`.
