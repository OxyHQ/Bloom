---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`Composer(…).autoFocus()`, `Composer($draft, { autoFocus: true })`, `TextEditor(…).focusWhenPresented()`'
---

- `Composer(…).autoFocus()` (or the option `{ autoFocus: true }`): the composer's field takes the keyboard's focus when the composer appears,
  on the web, Android and iOS. In a sheet it waits for the sheet to finish opening, as the original's `useFocusWhenPresented` did for the
  Ask Alia sheet.
- `TextEditor(…).focusWhenPresented()`: `.autoFocus()` that, in a sheet or dialog, waits for it to finish opening. The DOM waits for the
  panel's enter animations (`whenPresented`). Android's sheet provides `LocalSheetSettled`, which `AutoFocusOnce` waits for. SwiftUI's
  sheet sets `bloomSheetSettled` when its card's enter is done (`SheetEntry`), and `FocusWhenPresented` waits for it. A field's
  `.autoFocus()` is unchanged.
