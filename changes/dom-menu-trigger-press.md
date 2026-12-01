---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the DOM renderer, a press on a `Menu`'s trigger inside a pressable row (a click, or Enter or
  Space with the trigger focused) opens the menu and no longer presses the row too: the trigger is
  the innermost pressable, as on React. A pressable answers only the keys pressed on itself.
