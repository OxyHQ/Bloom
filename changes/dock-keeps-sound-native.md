---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android and iOS: the shell's media dock keeps playing as a feed video autoplays into view. A video `.autoplay()` starts is a preview,
  silent beside a kept player playing with its sound and never superseding it (Android's `MediaSound`, pure Kotlin, held on the JVM by
  `scripts/media-sound-conformance.sh`; iOS's `VideoPlayer.silentNow`). Only a video the reader or the app plays takes the sound and
  closes the dock.
