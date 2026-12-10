---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom check` warns (B0500) on a button made by hand (`.onPress` on a stack, a text, an icon, a label or a group that also paints itself:
  `.background`, `.glass`, `.corner`, `.border`, `.ring`, `.blur`, or says `.role(.button)`), on a repainted Button (`.background`, `.corner`,
  `.padding`, `.border` or `.ring` on a Button or a FAB) and on a look chosen by the scheme (`.when(.dark)`), each naming the Button
  configuration or the token to use instead (ADR 0015). A rule reads a member written by its name (`.role(.button)`, `.when(.dark)`).
