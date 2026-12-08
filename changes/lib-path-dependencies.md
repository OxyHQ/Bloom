---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloomc build --lib` builds a library that imports a module of a package it depends on by `path:`: the dependency's modules are compiled into `<out>/deps/<package name>/`, or imported from `<npm>/bloom` when the dependency names its npm package (`.package("OxyCore", path: …, npm: "@oxy.so/core")`). It stopped with "outside the package: a library's modules are its own".
