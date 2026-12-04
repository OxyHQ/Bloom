---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- A binding module imports from its JS package only the names it reads (no more `import * as`)
  and exports each binding, so a bundler's tree shaking drops the bindings nothing reads and the
  package code behind them. A screen built from `Data.bloom`'s models alone no longer keeps Bloom
  Data's query engine.
