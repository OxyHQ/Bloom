---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`.transition(.reveal)` on an id''d list item, `DataTable(animatesRows: true)`'
---

- `.transition(.reveal)` on the item of an id'd list (`ForEach(files) { f in FileRow(f).id(f.id).transition(.reveal) }`): an item the list
  gains grows from nothing to its height while its content comes down (400 ms decelerating, fading in over 240), and one it loses stays in
  place, inert, while it collapses away (225 ms accelerating, fading out over 160), then leaves. Only a change plays: a list's first rows,
  and a list none of whose items stayed (a page turned), are drawn as they are; with reduced motion nothing plays. The web plays it in CSS
  (`transition.ts`, `@starting-style`, the height where the browser interpolates it), Android with `BloomItems` (`ItemPresence.kt`). The
  timings are the new motion tokens `reveal`, `revealFade`, `conceal` and `concealFade` (on the new `decelerate` and `accelerate` curves).
  `DataTable(animatesRows: true)` plays it on its rows, as the kit's storage table did.
