---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android: `Dialog(content).presented($open)` is `BloomDialog`, which a phone presents from the bottom as the `.sheet` does,
  with its `.title` (heading its body), `.label`, `.padding`, `.frame(maxWidth:)`, `.maxHeightRatio`, `.scrollable()` and `.dismissOnBackdrop(false)`
  (`BloomSheet` takes the last three too). A view held as a value presents a sheet (`content.sheet(open, { … })`) as a node does,
  and a sheet's content may be any view (`{ AskAliaSheet() }`), as the DOM's: a `BottomSheet` there is only where its own
  options are written.
