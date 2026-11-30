---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The Kotlin backend covers the language's last four constructs, as Swift runs them:
  - a struct's `mutating func`, computed `set` and observed `var` (`willSet`/`didSet`) run as the checker's lowered functions (`Counter$bump(inout self, …)`, `Gauge$set$level`), the receiver's copy written back to its place; a class's observed field has a store of its own, so its `init` and its observers' own writes bypass the observers;
  - subscripts (`grid[r, c]`, `+=` through one, several told apart by their labels): a struct's on a copy written back, a class's in place;
  - `fallthrough`: the next arm's body runs after the arm's, its pattern untested;
  - associated types: `associatedtype Item` is the interface's type parameter, a conformer gives it (`Container<Long>`), and `C.Item` of a `C: Container` is the function's own type parameter.
- Property wrappers on Kotlin: the parser's tree is lowered as the checker lowers it (`backend::lower_wrappers`), so `_level` and the computed `level` are emitted.
- Kotlin collections: `[Int]()`/`Set<T>()`, a list literal where a `Set` goes, `Set`'s mutating members in place (`MutableSet`), a dictionary's and a set's sequence methods (`d.filter { $0.value > 1 }` gives a dictionary back), `{ k, v in }` over a dictionary's elements, `reduce(into:)`, `contains(where:)`/`allSatisfy`, and a `[K: V]` element write.
- `crates/native/scripts/jvm-programs.sh` runs the TypeScript tests' own programs (`test/packages/format-app/Sources/App/{Observers,PropertyWrappers,Mutating,Setters,Subscripts,AssociatedTypes,Collections,Dictionaries}.bloom`) on the JVM against those tests' values, plus a `fallthrough` program.
