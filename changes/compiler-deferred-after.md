---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Deferred(after: preloadTagField()) { FeedBuilder(…) } placeholder: { Shell() }`: the placeholder
  stays until the lazy views in the content have loaded and the pending value (a TS promise or a
  Bloom `async` call) has settled, a rejection included; it is started once per mount. On TS it is
  the runtime's `DeferredAfter`; on Kotlin a Bloom `async` call runs in a `LaunchedEffect` and the
  placeholder is drawn until it is done (a TS promise there is reported). `after:` of anything
  else is B0614. Without `after:` the output is unchanged.
