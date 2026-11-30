---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The standard library's native store modules (expo-sqlite, expo-secure-store, expo-file-system)
  are required from a platform file of their own, `native-storage.ts`, whose web version
  (`native-storage.web.ts`) requires none: a web bundle no longer carries them (71 KB of
  Mention's web `__common`). Behaviour is unchanged: the web never used them.
