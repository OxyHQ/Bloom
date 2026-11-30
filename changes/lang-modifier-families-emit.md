---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A module that chains a feature family's modifier imports that family for its effect:
  `.animation`, `.transition`, `.scale`, `.offset` and the other motion modifiers bring
  `import "@oxy.so/bloom-language/motion";`, `.alert`, `.dialog`, `.popover` and
  `.fullScreenCover` bring `/overlays`, and `.confirmationDialog` brings `/confirmation-dialog`
  (`MODIFIER_FAMILIES`, from `spec/language.json`'s `modifierFamilies`). A module with none of
  them imports none. A gate checks every emitted fixture: each table modifier it chains has its
  family's import.
- The motion values (`opacity`, `scale`, `move`, `animate`, `useMotionValue`, …) come from
  `@oxy.so/bloom-language/motion`.
