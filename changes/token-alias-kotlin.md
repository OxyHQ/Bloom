---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An alias of an app's token table (`public let liveRoomTokens = liveTokens`) compiles on Android: Kotlin reaches a table's nested
  objects through its name only, so the alias was `val alias = table` and every `alias.color.live` failed to build; it is now an
  object of its own whose scales are the table's (`val color = liveTokens.color`), and the emitter reads it as a table.
