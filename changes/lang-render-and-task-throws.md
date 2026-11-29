---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A layout's `Stack()`, `TabView()`, `Sheet()` and the router's other nodes are imported from
  `@oxy.so/bloom-language/router`, where the root (which has none) failed at module load.
- `Embed(content)` of a value whose first branch is a TS component's element (a closure giving
  `EmptyState(…)` or `Text(…)`) converts it with `toElement`, where React got a raw node.
- A choice of two components given to a TS component's prop (`icon: live ? RiA : RiB`, a
  `ComponentType`) is passed as it is, as one name already was, never converted to an element.
- The items of a TS value whose type is an uninferred generic's (`current ?? []` in TanStack's
  `setQueryData` without its type argument) are left for TS to type, where the emit wrote
  `NonNullable<>[number]`, which Babel rejects.
- A `try` inside a `task { }` no longer makes the closure the task starts in throw (Swift's
  `Task { try await … }`), so `let fire = { task { try await save() } }; fire()` needs no `try`.
- An `async throws` function given where a `() -> Unit` callback is expected fits, as its closure
  `{ try await f() }` already did (`onPress: remove`): nothing awaits it, and its error is its
  promise's rejection.
- A view whose props are all optional is declared `(props?: XProps) => ComposedView` in its
  `.d.bloom.ts`, so TS writes `toElement(X())`, as its doc comment says (TS2554 before).
