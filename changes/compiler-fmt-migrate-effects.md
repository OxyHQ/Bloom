---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate --from 0.x` writes a view's `effect` members as 2.0's modifiers on its body.
  An effect whose `id:` is any integer literal, or `()`, runs once and becomes `.onAppear { … }`,
  with each top-level `defer` as `.onDisappear { … }`. When a `defer` reads a local of the
  effect, the effect becomes one `.task { … }` that waits for its cancellation. `effect(id: x)`
  becomes `.task(id: x) { … }`, its `defer` running when the task is cancelled. A debounce
  (`setTimeout` cleared by its `defer`) becomes `sleep(for:)` before the work.
- An `effect` with no `id:` re-runs for what it reads, which no modifier can say, so it stays as
  it is. The one exception is the reset `if seen != v { seen = v; … }`, which becomes
  `.onChange(of: v)` when `seen` starts as `v` and nothing else writes it (`.onChange` does not
  run on mount, and in that case neither did the reset).
- Rebuilt bodies keep their comments. The notes give the line as written. Effects whose rewrites
  would overlap stay as they are, with a note.
- `bloom migrate --from 0.x` keeps a `@jsOptions` function's parameter labels, and writes a view's
  value refs (`@ref x = v`) as 2.0's `@State` of a `Ref(v)` read as `x.value`, interpolations
  included. A ref handed to a host view (`.ref(field)`, `.inputRef(field)`) becomes its
  `ViewRef<T>()`. A view where a binding shadows one of its value refs stays 0.x, with a note.
