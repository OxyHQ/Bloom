---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A struct's, an enum's and a class's type parameters can now be constrained, as in Swift: `struct Cache<K: Hashable, V>`, `final class Store<T: Equatable>`, `enum Change<T: Equatable>`, `struct Tagged<T> where T: Equatable`. Before, a struct's were B0106 and an enum's or class's did not parse. Each member, and each member of an extension of the type in its file, is constrained the same, and is passed its witnesses. A type written with arguments is checked against the constraints: `Cache<Point, Int>`, with `Point` not `Hashable`, is B0232. A constraint on a parameter the type does not declare is B0202. **AST:** `StructDecl.constraints`, `EnumDecl.constraints`, `ClassDecl.constraints`.
