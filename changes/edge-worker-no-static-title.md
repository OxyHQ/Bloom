---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The web Worker no longer marks a page's server `<title>` with `data-bloom-static-title`: the app's own title travels in the
  build's entry (`__bloomApp.title`), and the served title is the server's alone.
