---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The language server renames and finds a field or an enum case of an exported type across the
  package's files (a function or a field of another type with the same name is left alone), and
  analyses the files it reads in parallel: on Mention, a view's references in 12 files take 430 ms
  cold (721 ms before).
