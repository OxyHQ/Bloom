---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Per-module manifests: with `.modules(in: "Sources")` among a package's targets, every
  `Sources/<Name>/Module.bloom` (`let module = Module(dependencies: ["MentionCore"], native:
  .island)`, `.module`'s labels without the name) declares module `<Name>`, read into the same
  target list as `Package.bloom`'s own. Adding a module adds a file and never edits
  `Package.bloom`. `.app(…, dependencies: .everyModule)` depends on every module of the package.
  Imports are checked against each `Module.bloom`'s `dependencies:` (B0802), cycles across the
  files are B0805, a module declared both in `Package.bloom` and in a `Module.bloom` is B0813, and
  an unknown module's B0801 suggests creating its `Module.bloom`. `bloom check`/`build`, the IR,
  the native host and its islands, the Metro and Jest transformers (their cache keys hold every
  `Module.bloom`) and the language server (it watches `**/Module.bloom` and rebuilds the graph)
  read the merged graph. `Module.bloom`, like `Package.bloom`, is a manifest and never a module
  source. A manifest without `.modules(in:)` reads as before.
