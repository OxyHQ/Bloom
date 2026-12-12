---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The D-pad's focus ([TV](docs/tv.mdx) §2), SwiftUI's names: `.focusSection()` (a row, a rail, a control bar the focus enters as one
  and comes back into where it left), `.defaultFocus()` (where the focus starts: a section's first entry, a screen's first stop),
  `.onMoveCommand { direction in … }` (`MoveCommandDirection`: `.up`, `.down`, `.left`, `.right`), `.onPlayPauseCommand { … }` and
  `.onExitCommand { … }` (the remote's Back), and `.focusable()` drawn on Android and the web. Every view the D-pad can focus (a press,
  a focusable) wears Bloom's focus look while a key's focus is on it: it grows by the new `focused` scale (1.05) and rings in the
  foreground colour, concentric with its corner, with no shadow; touch never shows it. On Android a screen of a navigation stack is a
  focus section, so Back gives the focus back to the view that pushed the screen. A token written as a case compares with a value of
  its set (`direction == .left`). SwiftUI draws the ones the platform has (tvOS and macOS); an iPhone has no D-pad.
