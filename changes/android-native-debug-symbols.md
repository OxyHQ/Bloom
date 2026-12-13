---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a store release's bundle carries its native libraries' symbol tables (`ndk { debugSymbolLevel = "SYMBOL_TABLE" }`,
  `BUNDLE-METADATA/com.android.tools.build.debugsymbols`), so Play symbolicates native crashes and stops warning "This App Bundle
  contains native code, and you've not uploaded debug symbols"; the newest NDK the SDK holds strips the libraries the APKs carry.
  R8's mapping was already in the bundle. A library built with its symbols gives them (Allo's engine does now).
