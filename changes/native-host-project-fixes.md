---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom-native --android-project` with an application ID holding a Java reserved word
  (`org.mention.app.native`) builds: the namespace takes the word with a `_`, the ID stays.
- The project and `--runtime` carry the HTTP externs when the program compiles `HTTP` (the standard
  library is one module of many files, so the module's name never matched).
