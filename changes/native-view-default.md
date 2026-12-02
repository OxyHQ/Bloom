---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a view passed as a value with a fallback, `menu: moreMenu?.(account) ?? ProfileMenu(…)`,
  compiles: the lambda draws the first view when there is one, else the second (Mention's profile
  header).
