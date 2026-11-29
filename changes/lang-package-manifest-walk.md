---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `Package.bloom` is never compiled as a module source: `bloom check`, `bloomc check`/`build`, a
  module's file walk and `bloom-lang-dts` skip it when an app target sits at the package's root
  (`.app("App", path: ".")`), where it gave B0202 `cannot find Package` and B0212 on each member.
