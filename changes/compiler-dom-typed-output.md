---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The web's emitted TypeScript type-checks again (the compiler's `tsc` gate over every emit fixture), and several of the
  errors were wrong code at run time:
  - `.accessibilityState(checked: on, …)` hands each state on its own, so a state read from a prop or a `@State` is set;
    a whole-record getter set none.
  - `VirtualList(people, renderRow)` calls the row function with the item, and `VirtualList(xs.enumerated()) { i, x in … }`
    hands the runtime the list itself; both got the runtime's `{ item, index }` row or an `[i, x]` pair.
  - A view's `if item.origin == "server" { … } else { … }` reads the narrowed TS union member in each branch (it read an
    undeclared `item`), cast to that member; a narrowed `@State` (`selected != none`) and a `match` case's bindings are
    cast the same way, since a branch is a function of its own where TS does not narrow.
  - In a handler, a `.task`, `.onChange` or `effect`, an `if let`/`guard let`/`match` on a prop or a state binds the value
    it read once (`const $t0 = props.id`), so a later read (after an `await`) is that value.
  - `@Environment(\.contentInsets) var contentInsets` imports the runtime's getter under a name of its own; a view whose
    body is one function call returns its nodes (`$nodes`); a prop whose default is `none` reads as it is; a view's props
    default to `{}` only when every prop key is optional; a generic member function is not annotated with its
    witness-less type; declarations import `Observable` and `EnvironmentKey` from the DOM runtime.
