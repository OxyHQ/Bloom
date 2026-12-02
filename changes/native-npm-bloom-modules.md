---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `bloom-native` builds a Bloom module an npm package ships (`.package("OxyCore", npm:
  "@oxy.so/core", from: …)` and `import OxyCore`). React Native imports the module's compiled names
  from the package; a native build has none to import, so the module's files
  (`node_modules/@oxy.so/core/bloom/Sources/OxyCore`, less its `nativeExclude:` files) compile into
  the app as a module of its own (`bloom.<app>.oxycore`), against the app's one standard library.
  A module of such a package brings the modules it depends on, its own package's and other npm
  packages' (OxyAccountUI → OxyCore), and `--module` keeps them for the modules that import them.
  A module named as one of the app's is an error.
