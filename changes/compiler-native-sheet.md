---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin runtime has Bloom's sheet, `BloomSheet(open:onOpenChange:)`, the shell a menu, a
  picker, a dialog or a presented view goes through on a phone, as React Native's `SheetShell` over
  a detached `BottomSheetBase` draws it (geometry and motion measured on the Pixel 8a):
  - in its own window, 16dp in from the sides and above the navigation bar, with a 20dp corner
    on the theme's background and the pressable handle;
  - the app behind it blurred (Android 12+, where the device allows it), washed and dimmed, as
    Bloom's `Backdrop` does (`OverlayBackdrop`, `Modifier.bloomBackdrop`, `BloomWindowBlur`);
  - it rises on the sheet's spring and closes from the handle, a press outside, Back or a pull
    down.
- `rememberSelectionTick()`: the material's press haptic for a selection.
