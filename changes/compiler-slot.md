---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Slot()`: where a layout draws the route below it, with no navigator of its own (expo-router's
  `<Slot />`), anywhere in a layout's body (`VStack { Header(); Slot() }`). TS draws the language
  router's `Slot` (a deck panel's own on the web), imported under a name of the compiler's so a
  file's own `Slot` import stays its own; Kotlin calls the runtime's `Slot()` composable, which the
  Kotlin runtime has yet to provide. A call with arguments is B0207; the DOM renderer reports it.
