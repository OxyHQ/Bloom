---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.scrollLinked({ over, scale, x, y, opacity, anchor })` ties a view's transform and opacity to the nearest enclosing scroll's offset (Bloom's `useScrollOffset`). As the offset runs through `over`, each value goes linearly from the identity to the one given, clamped outside the range. A scale or opacity the chain also sets is multiplied, and an offset added.
  - It runs on the UI thread: Reanimated worklets derive each value, and Bloom's motion mapper writes them.
  - With no enclosing scroll, the view stays at the identity.
  - In `.bloom`: `.scrollLinked(over: 0...170, scale: 0.45, y: 16, anchor: .center)`.
