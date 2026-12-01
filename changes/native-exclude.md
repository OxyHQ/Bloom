---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom-native emit` builds a package from its manifest's `.app` and `.module` targets. An app
  target at the package root (`.app("Mention", path: ".")`) builds natively, including the files
  in its subdirectories, which the React Native build already compiled. Each file has its own
  Kotlin file name (`app/(tabs)/index.bloom` → `app_tabs_index.kt`). A `Sources/` directory with
  no target still builds as before.
- A new target argument, `nativeExclude: ["components/Batches", "app/web.bloom"]` (on `.app` and
  `.module`), lists the files and directories the native build leaves out. Paths are relative to
  the target's directory, like SwiftPM's `exclude:`. The React Native and web builds still
  compile them, so an app can build natively while its files move to the native backend one at a
  time.
