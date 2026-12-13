---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The app's screensaver ([Screensaver](docs/screensaver.mdx)): `"screensaver": { "screen": "screensaver/index.bloom", "idle": 300,
  "system": true }` in bloom.json's `app` (`Screensaver(screen:idle:system:)` in `App(…)`), a file declaring
  `public struct Screensaver: View`. The app's own host draws it full screen after `idle` seconds (60 at least, 300 by default) with
  no input while the app is in front and nothing keeps it awake, on Android (TV, phone and tablet), the web and iOS; any input wakes
  it and is swallowed with the rest of its key or press, and the app is where it was, its focus included. With `system: true` the same
  view is an Android dream (Android TV's screensavers, a phone or tablet while it charges or is docked). The setting's mistakes are
  B0811, the screen's B0870. A development build shows it on
  `adb shell am start -n <id>.dev/<id>.MainActivity --ez bloom.screensaver true` (Android) or `__bloomScreensaver.show()` (the web).
- `.keepAwake()`: while the view is drawn the screen stays on and the screensaver waits. `.burnInDrift()`: the view moves a few points
  along a slow figure eight (`spec.screensaver`). `@Environment(\.screensaver)`: the standard library's `ScreensaverContext?`, which
  host draws the screensaver, `none` outside one.
- Android: every key, touch, pointer and wheel of the app's windows goes through one entry, `BloomInput`, before the views and the
  shortcuts.
- While a screensaver shows its focus starts inside it, and a directional key (up, down, left, right) goes to its own screen first: one
  an `.onMoveCommand` there takes is its own; every other key (centre, Back, play/pause, a directional key nothing takes) wakes it.
- `ScreensaverSettings.shared` (standard library): `isEnabled`, observable, and `setEnabled(_:)`, the person's choice to turn the app's
  own screensaver off, kept for the app on the device (on by default); off, the in-app host never starts. The system's dream is the
  system's to turn off.
- `app.screensaver.on`: the form factors the screensaver runs on (`"tv"`, `"phone"`, `"tablet"`, `"desktop"`, `"web"`; every one by
  default), the in-app host and the dream alike: `"on": ["tv"]` gives the TV bundle both and the phone build, the web and iOS none. One
  of phone and tablet alone is told apart on the device (Android's smallest width, 600 dp and over a tablet; iOS's idiom). B0871 for an
  unknown or empty entry.
