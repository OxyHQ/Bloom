---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `@worker extern module "./engine" { … }`: a binding module's package runs in a worker of its own on the web, so what it holds (a
  wasm engine's memory, the keys it opens) never reaches the page's thread ([a module in a worker](../docs/bloom-toolchain.mdx#a-module-in-a-worker)).
  Each function is `async throws` and crosses by structured clone; the worker starts at the first call and serves every call of the
  page. `bloom build web` bundles it on its own as `worker-<hash>.js`, `bloom dev web` serves it from memory and `bloom test` runs it
  in a Bun worker. Misuse (`@worker` elsewhere, a function that is not `async throws`, a constant) is B0825.
