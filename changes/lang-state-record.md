---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An `@State` whose first value is a record literal (`@State private var draft = { title: "" }`)
  emits its lazy initializer as `() => ({ … })`, where `() => { … }` was a block and the module did
  not parse.
