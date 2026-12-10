---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.drag` and `.onDragEnded` are also told where the finger went down, from the view's top leading corner (`d.startX`, `d.startY`, SwiftUI's `startLocation`), on the DOM and Android: a stroke drawn with a finger is that point plus the distance.
- `.pinch` and `.onPinchEnded` are also told the two fingers' turn since the pinch began (`p.rotation`, degrees, clockwise, counting on past half a circle), on the DOM (from the pointers' angle, step by step) and Android (`calculateRotation`); a trackpad's pinch never turns. A sticker is moved, sized and turned with the same two fingers.
- `.onShake { … }`: the device shaken while the view is drawn, past 2.5 g once a second at most; Android's accelerometer and the browser's `devicemotion`, each listened to only while the view is drawn.
- `.scale(…)` takes a factor the view computes as it renders, as `.rotation` and `.offset` take theirs (`.scale(sticker.scale)`, SwiftUI's `.scaleEffect(s)`); the DOM and Android runtimes already drew a number.
