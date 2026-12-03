---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Development builds keep fresh array literals and concatenations writable when a local variable or private field mutates them in place.
