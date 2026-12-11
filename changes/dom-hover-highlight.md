---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The web draws `.hoverHighlight()` on a `VStack`, `HStack` or `ZStack` (Bloom's `SubtleHover`; it was B0960): the theme's wash (`--wash`) behind the stack's children while a mouse is over it, faded over 150 ms; a finger hovers nothing. `.hoverHighlight(active)` washes it while `active` is true, the pointer aside, so several views light up as one (Mention's feed: every post of a thread while one of them is under the pointer). An inset shadow paints it: no view of its own, over the stack's background and under its children. Android takes it too: `hoverHighlight = active` on the stack's composable, the wash cross-faded behind it while true; bare (`null`) it draws nothing, as a finger hovers nothing (the emitter wrote `true` for the bare form, a wash that never went away).
