---
package: '@oxy.so/bloom-language-codemod'
bump: patch
section: Fixed
---

- A file the codemod cannot read no longer stops the class pre-pass of the run; a `const` read of an inset with no initialiser no longer throws.
