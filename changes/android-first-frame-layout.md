---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android lays out the first frame as the last: a screen's bottom toolbar and a scroll's pinned view (`.safeAreaInset`) are measured before the content that keeps clear of them, in the same pass (their room was told after layout and reached the content a frame later), and Tabs' indicator stands under the chosen tab from the strip's first frame.
- `Viewport` on Android answers for the window the app is drawn in (the activity's configuration, as the app's root composes with it), not the display, from the first composition, and follows a rotation, split screen or a resized window (it read the width once, at launch, and never again).
