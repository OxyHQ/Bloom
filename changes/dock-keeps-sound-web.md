---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- The shell's media dock keeps playing as a feed video autoplays into view: a video started by `.autoplay()` is a preview, silent beside
  a kept player playing with its sound and never superseding it. It took the sound and the dock closed (`MediaDock.superseded`) the
  moment a feed video came on screen. Only a video the reader or the app starts (`play()`, the controls) takes the sound, and the dock
  with it.
