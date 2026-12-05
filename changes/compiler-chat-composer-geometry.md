---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `ChatComposer($draft, { onSend: send, onMicPress: dictate, placeholder: "Ask", maxLines: 4 })` is drawn by
  the Kotlin backend as the one compiled composer (the same `PortableComposer` that `Composer` is), and
  a `{ onMicrophone: … }` option of `Composer` or `ChatComposer` gives the send's slot a microphone
  while the draft is empty, as the React Native composer does. The DOM draws `Composer`'s options too; its
  `ChatComposer` is still reported.
- One bar, one geometry: `ComposerBar.bloom` derives the outside disc from the control and the capsule's
  inset (`outerDiscSize = controlSize + 2 * capsuleInset`), and every circular control of a bar
  takes one edge (the control inside the field's capsule, the disc outside it) on Kotlin, the DOM and
  React Native, so the main button is never larger than its neighbours.
