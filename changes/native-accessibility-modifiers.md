---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- **What a screen reader and a UI test read, on Kotlin.** These used to reach the node as arguments it doesn't take, so the file didn't compile. Each now does what React Native's prop does on Android:
  - `.label(…)` is the view's content description (`accessibilityLabel`).
  - `.testID(…)` is its resource id (`viewIdResourceName`), found by `By.res(id)`.
  - `.liveRegion(.polite | .assertive)` announces the view's changes. `.none` emits nothing.
  - `.hint(…)` is the click label of the view's own `.onPress` ("Double-tap to …"), Android's nearest to `accessibilityHint`. A view with no press of its own, `Button` among them, says nothing more.
