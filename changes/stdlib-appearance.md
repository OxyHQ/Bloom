---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Appearance` in the standard library: the person's choice of light, dark or the system's (`AppearanceMode`), kept across launches in a `KeyValueStore` (`mode`, any other value ignored,
  `reset()` forgetting it), observed, and its `scheme` is what `.colorScope(appearance.scheme)` takes (`nil` is the system's). One source for the DOM, Android and iOS, read once as
  the app starts. Read it through a property, `private let appearance = Appearance.shared`, as `Viewport.shared` is.
