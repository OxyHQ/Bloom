---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `Dialog(…children).presented($open)` presents Bloom's dialog as React Native does on a
  phone, through Bloom's bottom sheet in its own window:
  - the `center` placement (the default) floats 16dp in from the sides and above the navigation
    bar, 500dp wide at most, over the app blurred and dimmed at 0.7;
  - `.presentAt(.bottom, …)` (a phone is below every tier) hangs from the bottom edge up to
    `.maxHeightRatio` of the window (0.9 by default), dimmed at 0.28, with the navigation bar's
    height under its body; `.detached()` floats it instead;
  - a 28dp corner and BottomSheet's pill; it rises on the sheet's spring and closes from a press
    outside, Back or a pull down (a pull at the top of its scrolled body too), which sets the
    binding false; `.onDismissed` is called once it has left, and `.dismissOnBackdrop(false)`
    keeps it open against all three;
  - the body, `.padding` in (20 by default): the declarative `.title` and `.message`, then the
    children; it scrolls once the card is at its tallest, unless `.scrollable(false)`. `.label`
    names it, `.testID` tags it, and `.frame` (the centred card's size on a wider window) is not
    drawn on a phone.
- A side placement, `.header`, `.footer`, `.page`, `.buttons`, `.control`, `.sideGutter` and
  `.panelFrame` are reported, not drawn yet.
- `BloomSheet` (a menu's or a select's sheet) scrolls its body once the card is at its tallest, as
  Bloom's BottomSheet does by default, and any sheet closed by the reader (the backdrop, Back, a
  pull) leaves even when its owner keeps `open` set, presenting again once `open` has been false.
