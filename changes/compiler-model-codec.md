---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `modelStore(_:key:codec:persist:)`: a `Codable` `@Model`'s derived `T.store` now passes its codec
  (`T.self`). The data layer's `modelRegister` receives `encode`/`decode` closures built from it,
  so a store that keeps records as text (Kotlin's SQLite persister) can write them and read them
  back. The web keeps its JSON persister and ignores them. A model that isn't `Codable` passes
  no codec, as before.
