---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom test` and the DOM build find a module file that exists only as platform alternatives (`X.web.bloom`, `X.native.bloom`), which the compiler imports by its base name (`./X`): it failed with `Cannot find module './X'`.
