---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `toast(…)` on Kotlin: the runtime's `toast(message, type:, description:, duration:, id:)` and
  `BloomToaster`, the stack Bloom's React Native toaster draws on a phone: the notification card at
  its compact scale (radius 16, 1 px outline, a 28 status disc with the success, error, warning or
  info glyph, or the spinner for `loading`), the newest in front at the bottom edge with up to three
  collapsed behind it, each dismissed after its duration (3 s) or with a swipe to the left; a toast
  with the `id` of one on screen replaces it. A `bloom-native --android-project` app mounts the
  toaster over its `App`.
