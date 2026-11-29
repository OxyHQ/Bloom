---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's property observers: `var count: Int = 0 { willSet { … } didSet(old) { … } }`. `willSet` sees `newValue` and `didSet` sees `oldValue` (or the names written). Both run around every write, `+=` and mutating calls such as `items.append(x)` included, but not in the type's own `init` or inside the observers themselves, so a clamping `didSet` does not recurse. They lower to the property's setter (`T$set$count`), and a struct's write goes to a copy written back to its place. A `let` with observers is B0106.
- A member of an extension of a built-in type (`Array`, `String`, `Dictionary`, `Set`) now reads that type's own members on its implicit `self` (`filter { … }` without `self.`), as Swift's does.
- tree-sitter reads `{ get { … } set(v) { … } }` and `{ willSet { … } didSet { … } }` as an `accessor_block` of `accessor`s, not as a block of calls. The TextMate, highlight.js and Prism grammars scope the four words as keywords. **AST:** `TypeMemberKind::Stored.observers` (`Observers`).
