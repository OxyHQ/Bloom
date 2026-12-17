---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `.onTap { point in … }`: a single tap on any view, given where it went down, from the view's top left corner (`point.x`, `point.y`:
  px on the web, dp on Android, points on iOS), for a view whose taps are places (a live screenshot whose taps are clicks at the same
  point, a map, a canvas). The web hears the pointer's click (not one the keyboard makes, which has no point), Android Compose's
  `detectTapGestures(onTap)`, iOS `onTapGesture(coordinateSpace: .local)`; a tap on a control inside the view is the control's, and the
  view is made no button (an action stays `.onPress`). Before, only `.onDoubleTap` gave a point.
