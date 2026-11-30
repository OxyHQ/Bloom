---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A type's member named as a standard library function (`exp`, `log`) hides it only inside that
  type and its extensions: a free function of the same file that calls `exp(x)` imports the
  standard library's again, where it reported "cannot find `exp` in scope".
