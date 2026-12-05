---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.scrollEdge(.soft)` on the DOM: on a touch window the content is clear at the window's top (and a bottom toolbar's, bottom) edge and whole
  from `env(safe-area-inset-*)` plus 40px, on the same 17-stop smoothstep as the Compose runtime; a desktop window (fine pointer, no safe
  area) has no mask. It is the default of a top toolbar on a `.topToolbarPlacement(.overlay)` screen. `softToolbar` keeps the toolbar's veil.
