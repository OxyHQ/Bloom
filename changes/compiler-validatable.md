---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Validatable` (ADR 0007): declarative validation in the language, derived at compile time like `Codable` and written as
  plain Bloom for every backend. Constraints are attributes on the field (`@Min`, `@Max`, `@MinLength`, `@MaxLength`,
  `@MinCount`, `@MaxCount`, `@Pattern`, `@Email`, `@Url`, `@Refine`, `@Valid`, each with `message:`).
  `T.validate(value)` gives every `ValidationIssue { path, code, message }` of any value, and the `T.decode` of a `Decodable`
  type reads every field and throws one `ValidationError` of all the problems, each with its path (`address.street`,
  `tags[2]`). Messages are `String.localized` keys (`validation.<code>`). New diagnostics B0834 to B0839, among them a
  `@Pattern` that is not a regular expression, checked at compile time.
