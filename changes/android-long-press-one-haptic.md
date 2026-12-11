---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a long press vibrates once. Compose's `combinedClickable` gave its own long-press haptic besides Bloom's, and ignored `.haptics(false)`; every `combinedClickable` of the runtime turns Compose's off, so the one vibration is Bloom's, behind the scope. `PressAnchor`, written on every press and read nowhere, is gone.
- iOS: `Video` compiles again: the picture-in-picture window's next action and the up-next card were two stored properties named `nextVideo`.
