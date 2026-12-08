---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM draws `.animation(motion)`, `.animatesColors()` and `.delay()` as browser transitions: a change of the view's opacity, offset and rotation (and, with `.animatesColors()`, of its fill, border, outline and text colour: Tailwind's `transition-colors`, a hover wash) plays over the motion token's length and curve, on the compositor where the property allows it. A spring (`select`, `expand`) is its closed form sampled into `linear()`, the numbers native plays. `.animation` is a scope in inherited CSS custom properties, so an `.animatesColors()` view inside it plays with it; with a value (`.animation(.fade, x)`) only a change of that value plays. A theme switch is at once, and `prefers-reduced-motion` plays none. `.transition`, `.keyframes`, `.repeatForever`, `.phases` and `.matchedGeometry` are still not drawn.
