---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `if let` in a view's body (was B0960), Swift's condition list too
  (`if let list = names, list.count > 0`) and `if let x` shorthand. Each unwrapped value is a
  computation, so the arm is drawn again only when the condition changes, and what it draws from
  the name follows the value while it stays drawn. `if case`, and an `if let` that destructures,
  are still B0960.
