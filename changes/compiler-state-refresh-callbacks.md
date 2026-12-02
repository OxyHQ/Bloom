---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `@State` instance's closures follow the render: `@State private var like = Mutation(onSuccess:
  { _, _ in toast(label) }) { … }` built its instance once, so `onSuccess` kept the first render's
  `label` (a prop, a state, the locale) for good. Each render that commits now gives the instance
  the closures it was written with that read the render (`useLatest` on TS, a `SideEffect` on
  Kotlin), and the instance, with its `isPending` and `error`, stays. It applies to any class's
  `@ObservationIgnored var` that its `init` sets from the parameter of the same name; a closure
  that reads only module values is left alone. A call in flight reports to the latest
  `onSuccess`/`onError`/`onSettled`, as TanStack Query's does.
- On Kotlin, an `@Observable` class's `@ObservationIgnored var` is a plain field, not snapshot
  state: writing it no longer recomposes, and one set by `init` compiles.
- A class imported from another module keeps its `private(set)` and `let` fields' rules, so
  writing one from outside the class is reported there too.
