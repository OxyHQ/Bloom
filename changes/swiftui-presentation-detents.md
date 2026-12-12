---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- SwiftUI: a `BottomSheet`'s `.presentationDetents([.medium, .large, .fraction(0.3), .height(240)], selection: $detent)` is drawn: the sheet is SwiftUI's own, resting at those heights (`.presentationDetents`, its selection both ways), on Bloom's fill, corner and grabber, its content able to present Bloom's sheets in turn. A `PresentationDetent` value in the list, or the whole list a value, is drawn too. It was reported (`bloom check --platform ios` failed) since the previous release. The standard library's `PresentationDetent` is `BloomPresentationDetent` in Swift (`Renames.swift`: SwiftUI's own is opaque).
