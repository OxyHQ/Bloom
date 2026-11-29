---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's raw-value enums: `enum Tab: String { case home; case search = "srch" }` and `enum Level: Int { case low = 1; case mid }`. A `String` case's raw value defaults to its name, and an `Int` case's to the one before plus one. In TS a case is its raw value, so the enum is TS's own string or number union. `tab.rawValue` is the value, and `Tab(rawValue: s)` gives the case or `none`. Raw values are literals of the raw type and unique (B0217), and a raw-value case has no payload (B0106). `bloom fmt` and tree-sitter's `enum_case` keep `= value`. **AST:** `Variant.raw`. **IR:** `VariantDef.raw` (`RawValue`), `FieldRes::RawValue`, `CallRes::RawInit`.
