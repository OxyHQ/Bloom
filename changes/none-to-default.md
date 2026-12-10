---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An explicit `none` given to a parameter with a default other than `none` is `none` on the web, as in Swift and on Android, never the default (#1730): the call writes `null` (an optional argument `x ?? null`), the function takes `null | undefined` for it and reads `null` as `none` at its start (`const key = key$ ?? undefined;`), so JS's default parameter still takes the default for an argument left out. Types stay what `bloom check --tsc` reads: the parameter is `T | undefined | null`, the body's name `T | undefined`.
- A generic function's parameter of its type parameter given an explicit `none` is written with its type (`undefined as Item | undefined`), so TS infers the type parameter from it (`LiveChange<Item>`, not `LiveChange<undefined>`).
- A mutating member with a result on a field (`waiting.removeValue(forKey: id)`) changes one copy once: the result is read from it and the copy is the field's new value, its arguments read outside any closure (a narrowed `frame.packet.id` stays narrowed). `$mutated` types a map's or a set's copy as a `Map` or a `Set`.
- A modifier on a view the chain reads (`if let row = row { row.padding(…) }`, `source.sheet(…)` of a live view function) takes its nodes as a region (`$nodes($r(…))`), a `Node`, never a bare getter.
