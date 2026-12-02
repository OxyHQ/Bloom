---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `Button.pressed(on)` compiles and draws. A pressed button takes Bloom's selected paint
  (the palette's active state): a neutral button gets the tertiary background on a surface and the
  muted wash when plain, a toned plain or outline button gets its tone's subtle wash, and a filled
  one gets its fill 8% toward black. It announces its state as a toggle. Before, the emitter passed
  `pressed =` to a runtime `Button` that had no such parameter, which kotlinc rejected (Profile's
  poke). The new golden is button_pressed.
