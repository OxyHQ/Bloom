---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- `spec.generated.ts` no longer writes `MODIFIERS` (each modifier's parameter types) or
  `CONSTRUCTORS` (each constructor's node kind). Nothing in the runtime, its tests or the tools
  read them. A web build dropped them already, but Android and iOS, which do not tree-shake,
  bundled their 37 KB with every `.bloom` view. The compiler keeps its own tables
  (`spec.generated.rs`).
- `ENUMS`, the table of every enum's values, is no longer a runtime value of `spec.generated.ts`.
  The runtime reads four of its 244 enums as values, and those are `RUNTIME_ENUMS`. The whole
  table moves to `spec-enums.generated.ts`, which the runtime imports only as a type
  (`import type { ENUMS }`, so a value read is a type error) and the tests and parity cases read
  whole. It was one object, which no bundler can prune: about 21 KB on native, 15 KB on web.
