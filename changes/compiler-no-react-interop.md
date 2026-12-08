---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- The TypeScript emitter keeps nothing of the React target. A Bloom view handed where TS takes a React element (it crossed
  as `toElement(view)`), a function's `@State var` (a hook's `useState`), React's `lazy`, and a TS component, a `Screen`,
  `Deferred` or `Redirect` built outside a view are B0961 on the web; a function's `UniqueID()` is the DOM's `$uniqueId()`.
  A hook function (`func useX`) is a plain function: no `react/compiler-runtime` cache. No app used any of them.
- A `.d.bloom.ts` declares a view as the DOM runtime's function, `(props: P) => Node` (a modifier `(content: Node) => Node`,
  a screen the same), importing `Node` and `Value` from `@oxy.so/bloom-language/dom`; never `ComposedView`, `toElement` or
  React's `ComponentType`.
