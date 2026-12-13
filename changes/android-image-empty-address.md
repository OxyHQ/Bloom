---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: an `Image` with no address (an account with no avatar) is the placeholder alone, as the web's `<img src="">`: nothing is
  loaded, nothing fails. An address the image pipeline cannot read fails before any work and is not logged. Each was a
  `MalformedURLException` thrown and logged for every row drawn.
