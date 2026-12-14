---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.onDoubleTap` beside a `.onPress` is one gesture everywhere, and a double tap never also presses. The web counts the taps
  on its own 300 ms window instead of `click`'s `detail` (which follows the system's double-click time, so a second click after
  the window ran the press and then the double tap, and a phone's browser that counts no taps never double tapped); a click
  from the keyboard presses at once, and the second press of a double click selects no text. iOS gives the double tap
  precedence over the single tap (`TapGesture(count: 2)` before `TapGesture()`), where both ran.
