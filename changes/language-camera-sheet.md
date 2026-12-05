---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `BottomSheet` has `.presentationCornerRadius(_:)` and `.bleed()` in the language (the spec, its reference and the DOM
  runtime draw them; the React path ignores them). The DOM runtime exports `m$presentationCornerRadius` and `m$bleed`.
- On the DOM a ZStack's child with `.frame(maxWidth: .full, maxHeight: .full)` fills it, a stack with a `Spacer` fills the
  ZStack along its axis, and `.clipped()` clips any view.
