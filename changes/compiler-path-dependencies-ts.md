---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A package on disk (`.package("Kit", path: …)`) is built by the web build and run by `bloom test`: each
  file is written at its path from the nearest directory that holds the app and the library, so the relative
  imports between them still resolve and nothing is written into the library.
- `bloom-native emit` loads the library modules the program imports, not every module of the library.
