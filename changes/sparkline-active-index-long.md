---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: `Sparkline(…).activeIndex($index)` compiles. The runtime's binding was a Kotlin `Binding<Int?>`, and a Bloom `Int?` state binds as a `Binding<Long?>`: Mention's insights line (the day under the pointer) stopped every push's Android check. A golden now compiles it with kotlinc.
