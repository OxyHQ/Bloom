---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The Kotlin runtime has `Slot()` (expo-router's `<Slot />`): a layout draws the route below it
  there, the child route in front, which the host provides in `LocalSlotContent` around each layout
  it draws. Outside a host (a preview, a test host) it draws nothing. A Kotlin build of a layout
  with `Slot()` no longer fails at kotlinc.
