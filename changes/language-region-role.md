---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.role(.region)` (`'region'`): a landmark region, written as React Native's `role="region"` and the
  DOM's `role="region"`; Compose has no semantics role for it (the label still reads), and SwiftUI
  groups it as `accessibilityElement(children: .contain)`, as a `list` is. Mention's `<View role="region">`
  had no spelling.
