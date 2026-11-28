---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- Copy-on-write for a class's fields. A `private var` of an array or a `[String: V]` that its file writes in place is changed in place on TypeScript, one JS write each: `self.cache[k] = v`, `self.order.append(k)`, `self.seen += xs`. The theme engine's caches are this case. Reads that keep nothing stay in place (`self.cache[k]`, `.count`, a member without a closure, `==`). A read that escapes is a copy, and so are a loop over the field and a member that takes a closure. A value the field is set from that another name may hold is copied too. An `@Observable` class's fields still get a changed copy. In Node, 20,000 writes to a dictionary and an array field took 44 s rebuilt and 3 ms in place.
