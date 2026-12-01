---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloomc build --lib`: an `@Observable` class's store is now the library's own copy of the
  language's React-free `Observable` (`std/Bloom/language/observable.js`), as its string helpers
  already were. Before, the class imported it from `@oxy.so/bloom-language/core` (React's entry)
  or `/dom`. A library with models now needs no `@oxy.so/bloom-language` and brings no React, under
  either renderer and either `--emit`. Views observe a model through its
  `$subscribe`/`$version`, so a library's model is observed as the app's own are.
