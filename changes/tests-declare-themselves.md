---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- A test target declares itself beside its files, as a module does: `Tests/<Name>/Module.bloom` holding
  `let module = Tests(dependencies: […])`, read with `.modules(in: "Tests")`. A package may give `.modules(in:)` once per
  directory. BloomUI's `ui/Package.bloom` keeps no list of test targets, so two pull requests that each add one never
  collide there.
