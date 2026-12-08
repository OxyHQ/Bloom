---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- The VS Code extension walks the workspace for its packages at most every few seconds, however many of its tools ask on
  a save (the routes view, the tests, the catalogs).
