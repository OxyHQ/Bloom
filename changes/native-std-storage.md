---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- **The standard library's `KeyValueStore`, `SecureStore` and `FileStore` on Kotlin.** Before this, a program that used them didn't compile: `storageGet`, `nativeGet` and the other externs had no Kotlin implementation.
  - A `--std Storage` build now writes `StorageExterns.kt` over Bloom's own storage module's stores (`BloomStorage`'s `Stores.kt` and `Databases.kt`).
  - Those are the same SQLite table, Keystore-held key and app files a React Native build keeps the values in, so an app moving from React Native to the native host under its own application ID keeps every value.
  - `compile-goldens.sh` now compiles Storage too.
