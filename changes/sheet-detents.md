---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `BottomSheet(…).presentationDetents([.fraction(0.3), .medium, .large, .height(240)], selection: $detent)`: the heights a sheet rests at
  (the standard library's `PresentationDetent`, SwiftUI's), on the DOM and Android. It opens at the selection (the smallest without one); a
  drag moves it between its detents, a flick goes on to the next one its way and a slow release settles on the nearest; a drag below half
  the smallest closes it (unless `.interactiveDismissDisabled()`); its content scrolls only at the largest, a drag that reaches it going on
  as the content's scroll; the keyboard pushes it; reduced motion snaps it. The selection is written when a drag settles, and a write moves
  the open sheet. On the web the panel is as tall as its tallest detent and moves by a transform alone (a registered `--bl-sheet-y`), its
  content's room fitted once per rest; on Android, Compose's anchored drag of the existing sheet with the same anchors.
- Every bottom sheet on the web sits above the on-screen keyboard (the visual viewport's inset).
