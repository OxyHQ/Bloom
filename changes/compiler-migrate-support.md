---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A declared function alias (`typealias RowRenderer = (String, Float, String?) -> View`) writes its
  trailing optional parameters as TS's optional ones in its `.d.bloom.ts`, so TS code that calls it
  with fewer arguments (a test's `renderPost(post, depth)`) type-checks. A callback type TS only
  writes keeps them required.
- `bloom_lang::is_token` and `bloom_lang::swift_token_name`: whether a string is a token of a set,
  and its Swift name. These are what `bloom migrate` writes only when the result checks.
