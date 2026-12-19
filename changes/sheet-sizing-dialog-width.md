---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- `Dialog(…).frame(width:)` is drawn on Android: the card that wide (never past its `maxWidth`), a side sheet that wide, as the DOM's
  `--bl-dialog-width`; `.full` and `.auto` are the dialog's own width. It was reported.
- `BottomSheet { … }.sizing(.fill)` on iOS is SwiftUI's sheet at its large detent, as tall as its room, as on Android and the web; the
  SwiftUI backend wrote nothing for it. The modifier-coverage probe writes a sheet's non-default `.dragIndicator(.hidden)` and
  `.sizing(.fill)`, which every platform draws (its default draws nothing by design).
