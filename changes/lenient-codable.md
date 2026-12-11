---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@Lenient` on a `Codable` field reads what it can of a loose API: a list keeps the items that decode (`Array.decodeLenient`), a
  `T?` is `none` and a `T = d` is `d` where the value is absent, `null` or of another shape, instead of failing the whole value.
- Bloom's words add "Something went wrong" (`.failed`), "No results" (`.noResults`) and "Load more" (`.loadMore`).
