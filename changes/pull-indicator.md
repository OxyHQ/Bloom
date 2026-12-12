---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A pull to refresh drawn by the app's own view: `.refreshable({ refreshing, onRefresh, onPull: { progress in … } })` tells the app the pull's progress as it changes (0 to 1 at the threshold, held at 1 from a release past it until the app says it is refreshing, 0 then and after, never at the first frame) and the list draws no indicator of its own, so a screen makes its toolbar's logo the indicator, as Threads does. The list's own gesture is the pull and the rows never move for it. Android ticks a haptic as the threshold is crossed (the gesture's own on Android 14+) and, with animations off, fades its standard disc in with the pull instead of turning it; iOS reads the scroll's own geometry and phase from iOS 18 (the system's spinner before it).
- A screen's top toolbar stretches with a pull drawn by the toolbar's own view: a rubber band towards 48 points, its row's items centred in the taller bar, back in 0.3 s once let go, the content staying where it is (Android and the web; not under reduced motion).
- `SVGIcon(…)` as a pull to refresh's indicator, as Threads' logo draws itself: `.trace(progress)` gives the mark way to its light track and runs a dash along its stroke as far as the pull is to its threshold, leaving it at the threshold, the mark growing with the pull; `.traceLoop(on)` runs the dash back and on while refreshing and, turned off, draws the stroke in whole and brings the mark back with a halo; `.traceStroke(path, width)` is the stroke they follow (a letter's centre line), `.traceAccent(colour)` the halo's colour. Under reduced motion it fades instead. One frame function on the web, Android and iOS.
