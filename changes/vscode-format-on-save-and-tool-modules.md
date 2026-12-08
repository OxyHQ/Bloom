---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The VS Code extension is `.bloom`'s default formatter, so `editor.formatOnSave` (left as the user sets it) lays a file
  out as `bloom fmt` does, and **Bloom: Format Package (bloom fmt)** formats the whole package. It also activates in a
  workspace with a `bloom.json` or `Package.bloom`, and its tools keep working when the language server cannot start.
