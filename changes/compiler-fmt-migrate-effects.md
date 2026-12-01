---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate --from 0.x` writes a view's `effect` members as 2.0's modifiers on its body.
  `effect(id: 0)` and `effect(id: ())` become `.onAppear { … }`, with a top-level `defer` as
  `.onDisappear { … }`. `effect(id: x)` becomes `.task(id: x) { … }`, its `defer` running when the
  task is cancelled. An `effect` with no `id:` still re-runs for what it reads, which no modifier
  can say, so it stays as it is.
- `bloom migrate --from 0.x` keeps a `@jsOptions` function's parameter labels, and writes a view's
  value refs (`@ref x = v`) as 2.0's `@State` of a `Ref(v)` read as `x.value`. A ref handed to a
  host view (`.ref(field)`, `.inputRef(field)`) becomes its `ViewRef<T>()`.
