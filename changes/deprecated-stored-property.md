---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- `@available(*, deprecated)` and `@available(*, unavailable)` on a struct's stored property were ignored: a read of the property
  outside the struct's own body is now B0951 (B0952), in its module and in the modules that import it.
