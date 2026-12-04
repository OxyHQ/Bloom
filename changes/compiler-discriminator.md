---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@discriminator("type")` on an enum whose cases each hold one struct: a flat tagged union, as
  TS and JSON write one. TS's type is `({ type: "image" } & ImageMedia) | …`, a case is built
  `{ ...media, type: "image" }` and matched by its tag with the value bound as the struct. A
  `Codable` one decodes the struct of the tag's case from the same object and encodes the struct's
  fields with the tag (the standard library's new `jsonTagged`). A case that holds no single struct
  is B0106, a struct field named as the tag B0217. Natively the enum is unchanged (a sealed class);
  only its codec is flat.
