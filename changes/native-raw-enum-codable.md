---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a raw-valued Codable enum (`enum Visibility: String { case PUBLIC = "public" }`) now
  decodes and encodes as its raw value, as on TypeScript. Before, the runtime compared and wrote the
  case name, so every live Mention post failed to decode on Android at `PostMetadataState.visibility`
  (`"public"` is not `"PUBLIC"`). Raw-valued enums implement the runtime's `RawValued`. Int raw
  values code as numbers.
