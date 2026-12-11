---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- A bottom sheet's grabber is the header's first row, the sheet's own toolbar above what scrolls, and the toolbar of the screen it holds is
  the row right under it (ADR 0018): nothing scrolls under the grabber, which shows the sheet's own surface, and the screen's toolbar fades
  the content from its own top, as the original sheet did (with the strip inside the screen's toolbar, its edge laid a dark band over the
  grabber). Both are the sheet's handle. On Kotlin a full-screen sheet's toolbar pads by the safe area with `TopToolbar(…).safeArea(true)`
  (the screen's `topToolbarSafeArea`).
