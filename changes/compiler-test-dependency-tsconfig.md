---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom test` (and every DOM build) of a package that depends on another by `path:` resolves the DOM runtime in the
  dependency's files too: the dependency's own `tsconfig.json` (a package that also ships TypeScript, oxy's core) is no
  longer copied beside its files, where it hid the build's `paths` from them (`Cannot find module
  '@oxy.so/bloom-language/dom'`).
