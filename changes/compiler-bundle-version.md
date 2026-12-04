---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Bundle.main.version` and `Bundle.main.build` read the app's own `App(version:, build:)` of Package.bloom:
  from the manifest on Android, from the entry the DOM build writes on the web. An app no longer keeps
  a copy of its version that a script has to compare.
