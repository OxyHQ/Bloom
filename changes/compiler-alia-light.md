---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.aliaLight(corner?, paused?)`: Alia's light, the spectrum of the "Ask Alia" button, drawn round any view by the Kotlin
  backend (one AGSL shader in the draw phase, 30 frames a second, at rest when the system's animations are off, Android 13
  and later) and by the DOM backend (a conic gradient turned by one Web Animations track behind an SVG mask of the outline,
  at rest for reduced motion, `paused` and out of the viewport). SwiftUI reports it (B0960) and the React host draws nothing
  for it.
