---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `import lazy { ComposeScreen } from "./ComposeScreen"`, `Deferred { ComposeScreen(…) }
  placeholder: { … }` and `preload(ComposeScreen)`: a view whose module loads when it is first
  drawn or preloaded. On TS each name is one `lazyView(() => import("./X").then((m) => m.X))` (a
  plain `import()`, no static import), `Deferred` is React's `Suspense`; on Kotlin the view is a
  static call, `Deferred` draws its content and `preload` does nothing. A lazy view drawn outside
  a `Deferred` or used as a value is B0612, a lazy import of a non-view B0611, `preload` of
  anything else B0613; the DOM renderer reports it (B0960). The formatter and the tree-sitter
  grammar read `import lazy`.
