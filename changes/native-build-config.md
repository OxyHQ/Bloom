---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'app.debugCleartextHosts'
---

- `app.debugCleartextHosts` declares extra plain HTTP hosts for native debug
  builds. Use `["localhost"]` for a local service. A release keeps just the
  hosts explicitly declared for every build.
