---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android: `.when(.hovered)` and `.when(.focused)` hold while a pointer is over the view or a key's focus is on it: the chain
  is drawn in `bloomViewStates`, which follows the states outside it, and each variant applies in its place in the chain.
  `.when(.dark)` and `.when(.light)` read the scheme the view is drawn in (`LocalDark`).
  `.ring(color, width)` is drawn (`bloomRing`): a ring round the box that takes no room, in its corner's shape, as the DOM's
  box shadow.
