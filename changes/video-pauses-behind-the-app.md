---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a video no longer plays on with its sound when the reader leaves the app (home, another app, the screen off). One rule
  for every player (`MediaLifecycle`, on the app's foreground that `AppLifecycle` reads too): leaving the front pauses every video
  playing, its decoder at once, the media dock's too, and nothing starts behind the app; back in front none plays again with its
  sound, only a silent preview autoplaying on screen. A video floating in picture in picture keeps the app in front and plays on.
  iOS follows the same rule (`BloomVideoLifecycle`, from `AppLifecycle`).
