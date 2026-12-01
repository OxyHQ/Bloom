---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.link(href)` on a `VStack` or `HStack` compiles on Kotlin: alone, a tap opens the address with
  the platform's opener (the runtime's `Modifier.bloomLink`, `none` is no link); with the stack's
  own `.onPress` the press replaces the opening and the stack is announced as a link.
