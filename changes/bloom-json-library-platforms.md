---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom.json` takes `platforms` at the top: a library says the platforms it builds for (`"platforms": ["android", "web"]`) and stays a library; an app says them there or in `app.platforms`, not both. `bloomc build --lib --platform` refuses a platform the library does not list, and `bloom build <platform>` one a `path:` dependency does not. The schema (and the VS Code extension's copy) has it.
