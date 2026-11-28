---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's nested types. A `struct`, `enum`, `class`, `protocol` or `typealias` may be declared inside a struct, enum, class, view or `extension`. Outside its parent it is named by its path, in types and in expressions: `Locale.HourCycle`, `Locale.HourCycle.oneToTwelve`, `Outer.Inner(x: 1)` and `extension Locale.HourCycle`. Inside its parent, unqualified, it is the nested type, innermost first. That covers the parent's members, its nested types and an `extension` of the parent in any file. A nested type and a member of one name are a redeclaration (B0217). A type nested in a generic type is B0106 for now. In TS the path is written with `$` (`Locale$HourCycle`, its members `Locale$HourCycle$label`). The standard library's `HourCycle` is now `Locale.HourCycle`, and the old name is a deprecated `typealias`. **AST:** `TypeMemberKind::Type`, `AliasDecl.typealias`. **IR:** a `Def`'s name may contain `.`.
- `@available(*, deprecated)` and `@available(*, unavailable)` on any declaration, with `message:` and `renamed:`. A use of a deprecated declaration is a warning (B0951) and a use of an unavailable one is an error (B0952). With `renamed:`, the rename is the fix-it. A use inside a deprecated declaration is not reported, as in Swift.
- Swift's `typealias`. 0.x's `type X = T` still parses, with a B0951 warning whose fix-it is `typealias`.
- `bloom fmt --fix` applies the fix-its of deprecations (B0951) before formatting. The language server answers `textDocument/codeAction` with each diagnostic's fix-it as a quick fix.
