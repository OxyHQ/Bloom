---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Fixes for Devin's findings on the older language PRs (#1005–#1084), each verified by the review lane:
  - `for i in 0...i` reads the outer `i` before the loop, where it never ended, and `Array(i..<5)`
    no longer maps through a shadowed `i`.
  - Two optional `Int`/`Double`/`Bool`/`String` values are equal when both are `none`, TS's `null`
    or Bloom's `undefined`.
  - `break` in a `switch` that gives a value is B0219, where the value was `undefined`.
  - A `do` whose catches are typed only (`catch let e as HTTPError`) leaves the other errors to its
    function, which must throw (B0224), where they were rethrown unchecked.
  - `throws` is part of a function type inside a generic (`Box<() throws -> Int>` is not
    `Box<() -> Int>`), and a throwing function given by any expression (`map(h.parse)`,
    `map((parse))`) makes the call throwing.
  - A generic struct constraint holds by its arguments (`Box<Int>` does not satisfy
    `T: Box<String>`).
  - A local type that shadows an imported one never borrows the import's codec.
  - A hook given to a call in an optional chain (`title?.contains(useTerm())`) is conditional, and
    an array method's function value that is not a path (`xs.filter(make())`) is evaluated once,
    not once per element.
  - A generic view's helper that reads its witness (`item.title` of a `T: Titled`) stays in the
    view, where a module-level copy read an undeclared `$w_T_Titled`.
