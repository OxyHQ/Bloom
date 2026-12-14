---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: an enum case named after the type it carries (`case message(Message)`) compiles. Inside the enum's
  `sealed interface`, the case class `Message` used to hide the struct, so `data class Message(val _0: Message)` held itself.
  The struct is now written by its package there: in the case's fields, in the enum's members, and in a call that builds it.
