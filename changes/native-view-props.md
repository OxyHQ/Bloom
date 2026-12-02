---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a view built in place for a view prop (`Header(followButton: Text("Follow"))`) is passed
  as a composable lambda (`{ Text("Follow") }`). Before, the view was drawn as an argument. A
  modifier on a view value (`dot.padding(…)`, a prop unwrapped by `if let`) goes on a box around it,
  instead of on the lambda (Mention's ProfileHeader).
