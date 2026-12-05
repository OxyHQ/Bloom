---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A package imports the modules of another by `path:` (`.package("OxyCore", path: "../core/bloom")`,
  `import OxyCore`, a target lists the package in its `dependencies:`). The checker reads the
  module's public declarations, the Kotlin backend compiles the modules the app imports into its
  program (under the app's Kotlin package, `bloom.<app>.<module>`), and `bloom build android` copies the
  Kotlin of the `.native` targets of every package it depends on. A module of one name in two
  packages is B0807; a package the target does not depend on is B0802. The TypeScript library build
  still has no place for a module outside its package (`npm:` on the dependency imports it from
  the npm package's `bloom` entry, as before).
