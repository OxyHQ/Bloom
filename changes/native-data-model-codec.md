---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: a `Codable` `@Model`'s records persist. The model's codec (Data.bloom's
  `modelStore(…, codec:)`) is how its structs are written to the durable copy (Android's SQLite)
  and read back; a model with no codec keeps struct records in memory, as before.
