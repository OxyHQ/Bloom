---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom check` warns (B0532) on `Avatar(url)` with no options: with no picture it can show no letter, so the same person drew two
  fallbacks where one call passed the name and another did not. Give a person's avatar `{ name: … }`; a cover that is not a person
  (a feed's, a list's) is an `Image`. A warning, so no app's build fails on it.
