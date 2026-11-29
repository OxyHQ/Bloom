---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's associated types: `associatedtype Item`, `: Hashable` (its bound), `= Int` (its default).
  - A conformer gives it with `typealias Item = String`, or its members show it, or the default applies.
  - None given is B0231, and one that misses its bound is B0232.
  - In `<C: Container>`, `C.Item` is a type parameter of its own (`C$Item` in TS). A call gives it from its `C`'s conformance, so `head(IntBag(…))` is an `Int?`.
  - The witness's TS type carries it, as `Container$Witness<Self, Item>`.
  - `any Container` is B0204, as in Swift before 5.7.
  - tree-sitter, the formatter and the highlighters take `associatedtype`.
- **AST:** `Requirement::AssociatedType`.
- **IR:** `RequirementDef.assoc`, `types::assoc_param`, `Conformance.assoc`; a generic function's implicit `C.Item` parameters come after its own, with `(C, C.Item)` bounds named `Container.Item`.
- **CheckResult:** `assoc_generics`.
