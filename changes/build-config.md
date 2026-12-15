---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `bloom.json` takes `config`, an app's build configuration (ADR 0012): values by name, the same in every build or one per build (`"api": { "debug": "http://localhost:4140", "release": "https://api.example.com" }`), read as `BuildConfig.api` after `import BuildConfig`. The toolchain writes the module `BuildConfig` (`.bloom/config/BuildConfig/`) with the per-build values under `#if DEBUG`, so the web, Android and iOS each compile their build's value and `bloom check` checks both. A build without its value, two builds of different types, a name that is no constant or a library's `config` is B0818. An app without `config` builds as before.
