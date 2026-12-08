---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- The Android runtime no longer recomposes the screen for what its chrome measures. A bottom toolbar's height (a composer growing, the keyboard it rides) reaches the scroll's end through `ChromeInsets.reserve`, a function read in layout and draw blocks (`ScrollView`'s spacers and `safeAreaInset` slot, `VirtualList`'s content padding, the optical edge, the suggestion deck), instead of a state read while composing in a static composition local; a sheet reads the keyboard's and the navigation bar's room in layout instead of composing with them every frame of the keyboard's rise.
- A skeleton's shimmer, the typing dots and the refresh arc read their animation in the layer or the draw scope, not while composing: they no longer recompose on every frame.
- A message bubble, an AI chat user message and an avatar's initials disc are one layout modifier or a plain `Box`, not a `BoxWithConstraints` subcomposition each.
- `RecomposeProbe` (`adb shell setprop log.tag.BloomRecompose VERBOSE`) logs each run of the chrome's and the scrolls' bodies, and `crates/native/scripts/perf-chrome-device.mjs` reports frames, janky frames and those recompositions for a chat-shaped screen.
- `KeyboardOverlay` reads the keyboard's and the navigation bar's room in its frame's layout and draw instead of passing numbers read while composing; `ImageMessage` lays one photo or an album out in one `Layout` instead of a `BoxWithConstraints` per message. `Environment.safeArea` keeps its semantics (read while composing, the keyboard in it) and is documented; `Environment.safeAreaReader` gives the same insets read each time a property is asked for, so a layout or draw block follows the keyboard without the view recomposing.
- `crates/native/scripts/perf-pixel/perf-pixel.sh` measures the same session's frame times (`dumpsys gfxinfo`) on a real phone for a base and a perf apk; it is ready and has not been run on one (its README says how to build the apks under their own applicationId).
