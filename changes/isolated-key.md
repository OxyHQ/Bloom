---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `IsolatedKey(name:)` in the standard library: a non-extractable AES-256-GCM key the platform's key store holds (a `CryptoKey`
  kept in IndexedDB on the web, which `exportKey` refuses; an AndroidKeyStore key; a Keychain key on iOS), with `create()`,
  `importKey(_:)`, `seal(_:context:)`, `open(_:context:)` (`IsolatedKeyError.wrongKey` under another key or context), `exists()`
  and `delete()`. A `@worker extern module` seals with it inside its worker (`@oxy.so/bloom-language/dom/isolated-key`), so what it
  holds at rest (a wasm engine's state) never reaches the page.
