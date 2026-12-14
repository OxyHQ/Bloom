---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android names a token written by its Swift alias as a value (a function's returned `Corner`, `return .xxs`) by the runtime's own
  constant (`Corner._2xs`), as it already did for the same token written in a modifier: it was emitted as written (`Corner.xxs`),
  which Compose has not, and stopped the app's Android build.
