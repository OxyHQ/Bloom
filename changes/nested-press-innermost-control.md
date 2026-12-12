---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A press on a control inside a pressable view is the control's alone on the web, as SwiftUI and Compose resolve nested presses: the
  innermost interactive element takes the press (`inner-press.ts`). A trend's ⋯ opened its menu and the trend's screen too, because a
  `Menu` whose trigger is a plain view with the button role let its click go on up to the row's `.onPress`. Now `.onPress`, a list row's
  press, `.link(href)` around a row, `.onDoubleTap` and a video's tap leave a click on a button, a link, a menu's trigger, a toggle or a
  field in their content to it (pointer, touch, and Enter or Space on the control), with no `stopPropagation` in the control; a link
  around the row does not open either, and `.pressFade` and a list row's pressed fill stay off while the control is pressed. A disabled
  control is no control: the press goes to the row. A `Button` with no press of its own now keeps its click from the row as well.
