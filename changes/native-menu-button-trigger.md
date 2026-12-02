---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a `Menu` whose trigger is a `Button` (`Menu(Button(Icon(.more)).style(.subtle)) { … }`)
  opens. The button's own press took the tap, so the menu never opened (Mention's profile menu on
  Android). As React's `TriggerSlot` does, a button in a menu's trigger runs its own `onPress` and
  then opens the menu; a loading button opens nothing.
