---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@Spread let avatar: AvatarProps` in a 2.0 `struct X: View`: the fields of a struct or TS
  interface are props of the view, each by its own name (JSX's `{...props}`, so a TSX caller's
  flat props keep working), and `avatar` names their whole value (`Avatar(..avatar, size: .lg)`).
  This is the 2.0 spelling of 0.x's deprecated `..avatar: AvatarProps`. The Kotlin backend refuses
  it with a diagnostic instead of emitting a parameter named after the type.
