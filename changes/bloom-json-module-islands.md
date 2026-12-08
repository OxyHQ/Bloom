---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom.json` takes `modules`, what a folder cannot say of its module: `{ "FeedIsland": { "native": "island" } }` marks a module a native island, as `Package.bloom`'s `native: .island` does. A name no folder gives is B0816, with the closest one; the schema has it. ADR 0012 adds the design of build variants (flags beyond `DEBUG`, modules a variant leaves out), not built yet.
