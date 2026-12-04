---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Bloom's toaster on Kotlin, `BloomToastStack`. While it is drawn it is the app's
  `BloomToaster.show`, so every `toast(…)` and `toast.success(…)`-style call lands on it, not the
  platform's plain toast. It draws the stack as Bloom's React Native toaster does on a phone:
  - The notification card at its compact scale: radius 16, a 1 px outline, and a 28 status disc
    with the success, error, warning or info glyph, or the spinner for `loading`.
  - The newest toast is in front at the bottom edge, with up to three collapsed behind it.
  - Each toast is dismissed after its duration (3 s; a `loading` toast stays) or with a swipe to
    the left, unless it is `dismissible: false`.
  - A toast with the `id` of one already on screen replaces it.

  A `bloom-native --android-project` app draws the stack over its `App`.
