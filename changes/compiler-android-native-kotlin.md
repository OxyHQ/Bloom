---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom build android` of a standalone application copies the Kotlin of the package's `.native`
  targets into the app's sources, so the bare calls an `extern native "…"` makes are answered by
  them (before, the project compiled with an unresolved reference). A native target whose Kotlin
  directory is missing is an error naming it.
