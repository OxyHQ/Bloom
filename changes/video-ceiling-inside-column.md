---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A `Video` under `.frame(maxHeight:)` stays inside its column again: the stack that hugs it (Mention's media box, `.frame(width: .fit)`)
  is never wider than its own parent and a ZStack's track is that width, not the video's, so a wide video (or one whose shape is not
  known yet, 16:9) narrows to the column instead of sticking out of it; the stylesheet the DOM build ships carries the rule
  (`styles.generated.ts`, which the first fix had not regenerated).
