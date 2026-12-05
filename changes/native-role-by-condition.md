---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: `.role(pressable ? .button : .none)` on a stack is the view's role, chosen by the condition, not an argument of
  the stack's constructor.
