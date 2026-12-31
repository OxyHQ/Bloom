---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- On iOS the `.dialog($open, Dialog(…))` view modifier and typed breakpoint maps now compile. The dialog builds its content only when presented. A dialog with `.presentAt(.bottom, { md: .center })` opens as a centered card from 768 points up, respecting the safe area and the card's size limits. On smaller windows it uses the existing phone sheet.
- A dialog placed at `.start` or `.end` on iOS now opens against its reading edge. `.left` and `.right` stay physical in both directions. Side panels respect their width, keep the controls inside the safe area and leave scrolling to the panel when it uses `.scrollable(false)`. A scene overlay keeps the app palette at its point of presentation.
- The iOS `.onLayout` event reports positions relative to the enclosing stack, including moves without resizing. A selection that follows a row now stays with its label when a column opens or changes width.
