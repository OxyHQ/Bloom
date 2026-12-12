---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A native build chooses each file's platform alternative before it works out the modules the program needs: a module only another
  platform's file imports (an `X.web.bloom`'s) is no longer compiled into the Android app.
