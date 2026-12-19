---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- A web build lowers `TextEditor(…).showCount()` to the DOM runtime's counter (`m$showCount`) instead of failing with B0960.
