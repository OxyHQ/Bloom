---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Picture in picture on Android: a `Video` that allows it and says `.startsPictureInPictureAutomatically(true)` (off by default, expo-video's
  pair) floats in the system's window as the reader leaves the app while it plays with its sound, at its shape from its place on screen.
  The window draws the video alone, with play and pause and the app's `.onPreviousVideo` / `.onNextVideo` (named by `.labels(previous:
  next:)`), as many as the device shows; closing it pauses. The generated manifest declares `supportsPictureInPicture`. On iOS the same
  modifier is `canStartPictureInPictureAutomaticallyFromInline`; on the web Chromium's `autopictureinpicture`, and previous and next are
  the media session's tracks while it floats.
- On Android a tab pressed again scrolls its page back to its top first, as the web does, and only at the top runs `Tab.onReselect`.
