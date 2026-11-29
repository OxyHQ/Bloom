---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An Android app that moves from a `--with-expo` build to `bloom build android` keeps what it
  stored. Bloom's native storage module opens the `@Model` database and the `KeyValueStore` that
  expo-sqlite left in `files/SQLite/`, moving each to `databases/` once, after checkpointing its
  write-ahead log. Before its first read, its `SecureStore` copies the secrets expo-secure-store
  kept, once, honouring each store's key list and retrying on the next launch what the keystore
  could not read. It copies them only into a store no Bloom build has used, so a secret removed
  since never comes back. `FileStore` reads the files expo-file-system kept under their names as
  written (a space, an accent). Before, the app opened empty databases and a new keystore: its
  records were gone and its users were signed out.
