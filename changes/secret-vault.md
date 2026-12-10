---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `SecretVault` in the standard library: bytes kept secret on the device, asynchronous and never readable at rest, beside
  `SecureStore` (which keeps its meaning: synchronous strings, `localStorage` on the web). `SecretVault(name:)` with
  `put(_:for:policy:)`, `get(_:) -> [Int]?`, `delete(_:)`, `wipe()` (every key and the vault's wrapping key) and `keys()`, all
  `async throws` with `SecretVaultError` (`.unavailable`, `.unreadable`, `.invalidValue`, `.failed`), and `SecretPolicy`
  (`.thisDeviceOnly`, the default). The web keeps each vault's values in IndexedDB sealed with AES-256-GCM under a
  non-extractable `CryptoKey` (stored by structured clone, never exported; a fresh IV per value, the vault's and the key's names
  bound as additional data), asks for persistent storage on the first write and never writes Web Storage; it stops export and
  disk reading, not a script of the same origin. Android seals under an AndroidKeyStore AES-256-GCM key per vault (StrongBox where
  present, usable while locked for background push, no user authentication) into `noBackupFilesDir`, off the main thread. iOS
  writes Keychain generic passwords `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, never synchronizable. `bloom test` runs
  the web's sealing over memory.
