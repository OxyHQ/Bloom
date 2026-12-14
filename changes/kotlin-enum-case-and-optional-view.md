---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android: a payload case named like a type its enum writes (`case message(Message)`) takes a `_` in its Kotlin class
  (`Entry.Message_`), as a case named like Kotlin's `List` already did: the class shadowed the type inside the sealed interface, so
  it was `data class Message(val _0: Message)` and no `.message(m)` compiled. A routable enum's route table names its cases the
  same way.
- Android: an Optional's `map` to a view for a view prop (`trimmed: quote.map { q in Body(text: q) }`) is the lambda that draws
  that view when there is a value (`quote?.let { q -> @Composable { … } }`), not the drawing itself, a `Unit?` Kotlin refused.
