---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A generic class built with its type arguments written, `LiveList<Message>(key: { $0.id })`, is the class's `init` (`LiveList$$init(…)`), as the inferred `LiveList(key: …)` is: the web emitted it as a struct's memberwise literal (`{ items: [], key: … }`, no `Observable`, no methods). Its closures are checked with the written arguments, and arguments that contradict them are a mismatch. Kotlin already built the class; both have regression tests.
