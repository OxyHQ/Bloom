---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate`: Bloom's `toast` imported from `@oxy.so/bloom/toast` is written as the language's
  builtin `toast`, with no TS import (`toast.error(m)` → `toast(m, type: "error")`), so the module
  builds for Kotlin as for the web. A file that reads another member (`toast.dismiss`) keeps it.
