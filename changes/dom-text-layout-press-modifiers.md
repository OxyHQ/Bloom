---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime draws the modifiers Mention's web build found missing, each a B0960 before: `.underline()`,
  `.strikethrough()` and `.italic()` on a text (the lines together draw both), `.textShadow`, `.horizontalSpacing`
  and `.verticalSpacing` (a wrapping stack's two gaps), `.position({ top:, leading: … })` (out of the flow, from the
  parent stack, `leading` and `trailing` following the writing direction, `-sm` pulling past the edge), `.cursor`,
  `.pressFade(n)` (the view's own press at that opacity while pressed, in CSS), `.inverted()` on a button, and
  `.onDoubleTap`, which holds a `.onPress` on the same view back for the 300 ms double-tap window so the two are one
  gesture, as on Android.
- `.scrollLinked(over:scale:x:y:opacity:anchor:)` on the DOM is a scroll-driven animation (`animation-timeline:
  scroll(nearest)`): off the main thread, with no scroll position read. A browser without scroll timelines leaves
  the view at the identity. The CSS of `.pressFade`, `.inverted` and `.scrollLinked` is in a page only when it
  draws them.
