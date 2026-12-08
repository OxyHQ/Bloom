---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `bloom.json` package: a top-level folder's loose files (`state/*.bloom`, `conformance/*.bloom`) are its folder's module, as ADR 0012 says, when the package's root also holds files (the app, or the library's own module). The root's directory, `.`, counted as deep as a top-level folder, so the root took those files.
