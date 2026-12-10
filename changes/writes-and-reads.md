---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A class's field written through another class's field (`self.inner.count = 3`, `self.holder.inner.count = 6`, `local.inner.count = 7` with `inner` a class) is written in that object, through its store when it is observable, on the web and Android: it was a copy of the object put back in the field (`self.$set("inner", { ...self.inner, count: 3 })`, Kotlin's `this.inner.copy(…)`), which replaced the class with a plain value and lost the write. A `let` holding a class is written through, as Swift's is (it was B0403). The standard library's Engine.IO session writes `self.memory.webSocketFailed` directly again.
- `body` names a closure's parameter (`{ body in … }`, `{ (body: String) in … }`), as the other keywords that never start an expression do.
- A `private` type's members are its file's: lowered to `T$m` they are no longer offered to the module's other files, where a call of another type's member of the same name (`self.send(…)` of `HTTPClient`) imported the private one and failed (B0603). The Engine.IO session's `write` is `send` again.
- A free function that reads an `@Observable` model through its type (`func hasUnread() -> Bool { Store.shared.unread > 0 }`), or calls one that does, of the file, the module or another module, is read in a reactive region where a view's body calls it (a node's or a modifier's argument, a branch, a body `let`), so it draws again when what it read changes; Kotlin already recomposed it.
- Kotlin: `xs ?? []` and `table ?? [:]` take the empty value's type from the left side (or the whole) when the checker left the literal's unsolved, never `listOf<Any?>()`.
- An optional field of an `@Observable` store compared with `none` (`Menu.shared.reporting != none`) in a view's body, a modifier and a function holds a regression test on both backends.
