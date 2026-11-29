---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A struct's stored property written without a type takes its default's type whatever the
  default is (`var title = "untitled".uppercased()`, `var size = base() + 2`), as Swift infers it,
  in the module and for its importers.
