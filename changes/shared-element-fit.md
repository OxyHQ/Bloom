---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.sharedElement(id)` moves the picture, not only the box: a video or a picture shown whole in one view (`contain`, a feed's card) and
  filling the other (`cover`, a reel) changes its fit on the move's curve, its frame going from where the first view drew it to where the
  second draws it, instead of jumping to the second's crop on the first frame. The web places the new picture in its View Transitions group
  (and samples the FLIP), Android draws the overlay's picture by the same geometry (`SharedFlight.kt`, held to the DOM's by a JVM test);
  a `Video` in a shared view says where it draws its frame.
