---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `SessionStore(name:)`: values for this visit only, `KeyValueStore`'s interface over the tab's `sessionStorage` on the web
  (a reload keeps them, another tab never sees them) and memory for the app's process on Android, never written to the device.
