---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `lazyLoader(load)`, `asComponent(value)` and `isViewFactory(value)`: a React `lazy` loader whose
  module's `default` may be a Bloom view (made a component, once per view), which the language
  compiler wraps `lazy { … }`'s loader in.
