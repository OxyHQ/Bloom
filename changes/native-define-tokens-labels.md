---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `defineTokens(color: { white: "white" })`, the labelled call of its one object parameter,
  is the same token table as `defineTokens({ color: { white: "white" } })`. Before, each token was
  read as a scale and reported as one that is not a record literal.
