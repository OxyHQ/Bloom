---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The TS-to-struct interop rule (spec 10). A value of a TS-declared type fits where a Bloom struct is expected when every field the struct declares fits; an optional field may be absent. This is structural, as TS is, but only at the TS boundary. Bloom-to-Bloom stays nominal.
- The struct is a copy of its declared fields alone:
  - An extra TS field never reaches `==`, Hashable, Codable, `description` or copies.
  - A write to the struct never reaches the caller's TS object.
- A field that doesn't fit is B0201, naming it.
- **CheckResult:** `ts_structs`.
