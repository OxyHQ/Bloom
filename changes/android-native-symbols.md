---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Android: a store build's bundle (`bloom build android --store`, the TV bundle's too) carries its native libraries' symbol tables
  (`ndk { debugSymbolLevel = "SYMBOL_TABLE" }`), so Google Play symbolicates native crashes and ANRs and no longer warns that the
  bundle's native code has no debug symbols. The APKs it serves stay stripped.
