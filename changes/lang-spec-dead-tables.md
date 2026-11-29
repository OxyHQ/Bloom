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
