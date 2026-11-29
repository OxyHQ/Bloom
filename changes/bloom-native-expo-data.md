---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An Android app that moves from a `--with-expo` build to `bloom build android` keeps what it
  stored. Bloom's native storage module now opens the `@Model` database and the
  `KeyValueStore` expo-sqlite left in `files/SQLite/` (moving each to `databases/` once, after
  checkpointing its write-ahead log), and its `SecureStore` copies, once, the secrets
  expo-secure-store kept, honouring each store's key list, before its first read. Before, the
  app opened empty databases and a new keystore: its records were gone and its users signed out.
