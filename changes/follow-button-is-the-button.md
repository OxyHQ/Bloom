---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `FollowButton` is Bloom's one `Button`: on Android it hands its two words to `Button(content: …)` instead of drawing its own
  height, padding, corner, glass and label type, and on the web its words take the Button's label type and padding (no 14/600
  type or zero label padding of their own); while following it takes the Button's `.pressed` paint on both. Tests keep a
  surface or a type of its own from coming back.
