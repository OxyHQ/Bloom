---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `.environment(\.k, value)` takes the environment key `k` the file declares or imports, as
  `@Environment(\.k)` does: it was B0212 ("which struct is this key path into?"). The value is checked
  against the type the key holds, and a `\.k` that is no key is B0202 with the way out (Mention).
