---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.scrollEdge(.soft)`: Apple's soft scroll edge in the safe areas of both edges (the status bar and cutout, the gesture bar): the content goes to transparent there on a smoothstep, with no band, tint or line; it is the default of a top toolbar on a screen with `.topToolbarPlacement(.overlay)`. `.scrollEdge(.softToolbar)` fades over the toolbar instead.
