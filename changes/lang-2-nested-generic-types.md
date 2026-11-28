---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A type nested in a generic type now captures its parent's type parameters, as in Swift; before, it was B0106. Inside `struct Paged<T>`, `Page` is `Paged<T>.Page` and sees `T`. Outside, it is written `Paged<Int>.Page`, in types and in calls. It is hoisted as `Paged.Page<T>` (TS `Paged$Page<T>`), with the parent's parameters first. A nested type's own parameter that repeats the parent's is B0217. A protocol nested in a generic type, and a type nested in an extension of a generic type, stay B0106. The parser, the formatter, tree-sitter (`user_type` takes arguments after any name of the path) and the TextMate, highlight.js and Prism grammars read `Paged<Int>.Page`. **AST:** `TypeKind::Named.split`, and `Requirement::Func.decl` is boxed.
