---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.drag { d in … }` (`.drag(.horizontal) { … }`, `.drag(.vertical) { … }`) and `.onDragEnded { d in … }`, `.pinch { p in … }` and `.onPinchEnded { p in … }` on any view, on the DOM and Android: a drag is told how far the finger has gone since it went down and how fast (`(x, y, velocityX, velocityY)`, px or dp, a second over the last 100 ms), along one axis with the other left to the scroll (`touch-action`), past the touch slop, its closing click never the view's press; a pinch its spread as a factor and its speed (`(scale, velocity)`), a trackpad's Ctrl-wheel pinch on the web too. Pointer Events on the DOM (`gestures.ts`), Compose's touch slop, `VelocityTracker` and `calculateZoom` on Android (`bloomDrag`, `bloomPinch`). Both were spec entries no backend drew (Android passed them to the node as parameters it does not have).
- `.onDoubleTap { point in … }` is given where the second tap was, from the view's top leading corner (`onDoubleTapAt` on Android), beside the view's press or alone.
