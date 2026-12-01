---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate`: Bloom's `toast` imported from `@oxy.so/bloom/toast` is written as the language's
  builtin `toast`, with no TS import, so the module builds for Kotlin as for the web. Each call keeps
  its spelling (`toast(m)`, `toast(m, type: x)`, `toast.error(m)`), which the language emits as
  written, so a TS test's mock of either form holds. A file that reads another member
  (`toast.dismiss`) keeps the import.
