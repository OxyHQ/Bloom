---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: the standard library's `Data` module (`@Query`, `@PagedQuery`, `QuerySpec`, `QueryCache`,
  `Mutation`) emits Kotlin that type-checks, all but its runtime externs (#1286).
  - It pulls in Core, JSON, Time and Concurrency.
  - A generic `typealias` keeps its parameters.
  - A class's `static let` is a top-level value.
  - A generic extension's `init` returns its generic type.
  - A class's `init` names its call sites' arguments.
  - A class's members drop the class's own type parameters.
- Kotlin: a constrained extension of a generic type the program declares
  (`extension Paged where T: PageOfItems`) gives extension functions bounded as its `where` says
  (`fun <T : PageOfItems<T, T_Item>, T_Item> Paged<T>.mapItems`). Before, its members were
  inside the class with no bound. A protocol with both `Self` and an associated type bounds `Self`
  by its own parameters.
- Kotlin: methods told apart only by their labels (`invalidate(_:)` and `invalidate(exactly:)`) are
  each named after their overload (`invalidate_0_exactly_refetch`), as free functions already
  were, and a call names the one the checker picked. Kotlin overloads by type alone, so before,
  two such methods with the same types conflicted.
- Kotlin: a function named as a hook (`use` and an uppercase letter) is `@Composable`, so the hooks
  it calls compile.
- A constrained extension's computed property (`extension Shelf where T: Stack { var allItems: … }`)
  is passed its witnesses on TypeScript, as its methods are. Before, a read called it without
  them and failed at run time.
