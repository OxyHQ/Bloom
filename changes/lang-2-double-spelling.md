---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Diagnostics, hovers, generated bindings and the spec spell the floating-point type `Double`, as
  the language and Swift do (`expected \`Int\`, found \`Double\``). `Float` is still accepted as
  the same type.
