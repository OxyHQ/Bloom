---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `BottomSheet` takes `.maxHeightRatio(r)` (at most that share of the window's height: the original Ask Alia sheet's 0.83) and `.maxWidth(w)` (its widest, centred: 600 for a floating Ask Alia sheet, with `.presentationCornerRadius(40)`), and `.manualActivation()` builds for the DOM (the grip is the one handle there already).
