---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `compact()` on Android shows at most one decimal, as the web and iOS do: ICU's default of two significant digits wrote 15,500 as "16K"
  where the other hosts wrote "15.5K".
