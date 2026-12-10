---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A module file written only for the native platforms (`X.native.bloom`, no `X.bloom` or `X.web.bloom`) is left out of the web's
  graph: `bloom test`, `bloom dev web` and the web build read a `X.bloom` that was not there and stopped with "No such file or
  directory" (oxy's `OxyNativeHost.native.bloom` stopped every Mention and Gemies push).
