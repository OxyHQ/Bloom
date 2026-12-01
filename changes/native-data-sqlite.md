---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@Model` records persist on Android with no native module: `SqlitePersister`, `@oxy.so/bloom-data/sqlite`'s
  persister on Kotlin (the same three tables, its no-JSON-functions form), over Android's own SQLite
  (`AndroidSqlDatabase`). A host opens an account's store at launch with `openBloomData(context)`.
  The data conformance suite runs its durable-copy scenario over a real SQLite file too, and it prints
  what the TypeScript runtime prints.
