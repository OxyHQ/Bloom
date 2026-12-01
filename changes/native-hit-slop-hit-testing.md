---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- **`.hitSlop` and `.allowsHitTesting` on Kotlin.** These used to reach the node as arguments it doesn't take, so the file didn't compile. Each now does what React Native's prop does on Android:
  - `.hitSlop(.md)` and `.hitSlop(.vertical, "4")` widen the reach of the view's own `.onPress`, side by side. A later side overrides an earlier one, as with React Native's `hitSlop` insets. The view's layout and drawing don't move. A touch in the slop that falls past a parent that clips (a scroll) doesn't reach the press, as on React Native's Android.
    - On a rounded view, the press sits outside the corner's clip, so the slop reaches past the corner wherever the chain rounds the view.
    - TalkBack's focus rectangle grows with the slop.
    - A view with no press of its own has nothing to widen, as on React Native. On `Button` and `Action`, `.hitSlop` is reported as not yet covered; they keep Compose's 48 dp touch target.
  - `.allowsHitTesting(false)`, or a condition, is `pointerEvents="none"`: no press inside the view takes a touch, and the touch goes on to the views behind and to the presses around it.
    - It covers the `.onPress`/`.onLongPress`/`.onDoubleTap` of views, and the presses of Button, Tabs, Toggle, the follow and engagement buttons, and the password reveal.
    - Not yet covered: drags, swipes, pinches, hovers, scrolls and a text field's focus still take touches inside it.
    - `.children` (`box-none`) emits nothing, because a Compose view with no press of its own already takes no touch. On a view with its own press, `.children` and `.self` are reported as not yet covered.
  - The Kotlin theme gains the `HitSlop` scale (`spec.scales.hitSlop`).
