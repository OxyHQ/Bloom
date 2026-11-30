---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- What plays and what a view presents are feature families, drawn only once loaded:
  - `@oxy.so/bloom-language/motion` (new) holds the motion values, transitions, keyframes and
    namespaces, and the motion layer the renderer draws a moving node and a text's roll with.
  - `/overlays` and `/confirmation-dialog` (existing) register what `.alert()`, `.dialog()`,
    `.popover()`, `.fullScreenCover()` and `.confirmationDialog()` draw.
  - `spec/language.json`'s `modifierFamilies` names each family's modifiers. bloomc imports the
    family into every module that chains one (`MODIFIER_FAMILIES`), and the root loads every
    family, so hand-written imports from the root draw what they always drew.
  - A view drawn without its family throws in every environment, production included, naming
    the import. A production build never drops an animation or a presentation in silence:
    `package.json#sideEffects` declares the registering modules, and `verify-bundle.mjs` fails
    when a tree-shaken bundle of a family's bare import loses its registration. Its negative
    control, `sideEffects: false`, fails it.
  - `/core` no longer carries any of them: unshaken, 1381 → 1240 KiB (467 → 416 KiB gzip).
