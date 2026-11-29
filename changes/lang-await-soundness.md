---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- An awaited TS promise whose rejection would be dropped is B0223, with `try ` as its fix:
  `await save()` on a line of its own, `task { await save() }`, or `let n: Int = await count()`.
  It compiled to a `Result` that nothing read, so a rejection was silently lost. Write
  `try await` (Swift's form, which throws the rejection), `try? await` (now `T?`, where it was a
  `Result?`), or read the `Result` where it is asked for (`match await f()`, `let r = await f()`).
- A VirtualList's row in Swift's forms: a Bloom function of the item given by name
  (`VirtualList(people, renderRow)`, as `List(people, rowContent:)`) is called with the item,
  where it was handed FlashList's `{ item, index }`; a trailing row may take the item and its
  index (`VirtualList(people) { person, index in … }`).
