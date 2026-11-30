---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `FollowButton($following, { label:, followingLabel:, accessibilityLabel:, accessibilityHint:, disabled: })`,
  Bloom's `media-header` FollowButton. It's a toggle whose label slides and fades between
  "Follow" and "Following" (8 points, 180 ms). It's `subtle` and `support` at `sm` by default:
  on Android 13+ the page lens React Native's Button is drawn
  by there (untinted, as a subtle button's lens is); earlier, the tone's tint composited onto the
  card (an opaque body, not a translucent wash over what is behind); behind its accent text, and while following, the selected paint (the fill 8%
  toward black). `.style`, `.tint`, `.size` and `.loading` are its parameters. Assistive
  technology hears a switch with its label, and the hint is the click action's label.
  `.material()` and `.iconOnly()` aren't drawn on Kotlin yet.
