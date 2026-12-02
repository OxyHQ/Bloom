---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- **A destructuring `let` of a record pattern on Kotlin.** For example, Mention's
  `let { user, canUsePrivateApi } = useAuth()`. The value is read once, then each field it names
  becomes a `val`: a field renamed (`canPost: allowed`), a nested record (`profile: { handle }`),
  and `_` skipped. 27 of Mention's app files use one. Before this, Kotlin reported it as
  unsupported.
