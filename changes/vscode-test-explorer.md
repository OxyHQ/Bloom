---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The VS Code extension lists each package's tests in the Test Explorer (`test("name")` in `*.test.bloom`, by file) and
  runs them with `bloom test` (all, a package's, a file's, or one by its name as Bun's filter), each passed or failed
  with its `#expect` message at its line and the run's output.
