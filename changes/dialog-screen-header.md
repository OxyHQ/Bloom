---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A screen's top toolbar in a `Dialog` ends with the dialog's close, as a sheet's does: the dialog gives it when it opens and to a screen that comes in while it is open. In a dialog or a sheet the toolbar is the dialog's 56 nav row, with Back and a title as without. Web.
- `TopToolbar(…).titleDisplay(.large)` draws the large title (32 on 38, bold, in the display face) and its second line as the screen's first row, under the bar, and the bar's title, its second level, fades in as the large one scrolls under it. SwiftUI's large title on iOS; Android keeps the title in the row for now.
- `TopToolbar(…).onBack(action)` with an action the program computes shows Back only while there is one, rather than a Back that does nothing. Web.
