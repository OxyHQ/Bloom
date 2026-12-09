---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A disabled `GroupedSectionItem` fades only when it takes a press, as the kit's `Pressable` branch does: a row that does nothing (this device's session, a method already in use) keeps its ink and is announced as disabled. Android now fades a disabled row that takes a press (it only stopped its presses). Web, Android.
