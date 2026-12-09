---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The player's settings menu has a Quality submenu where the media has renditions: Auto, then a row per picture height of the HLS
  playlist, the highest first ("1080p HD", "720p HD", "480p"; `qualityRows`), its title saying what plays ("Quality · Auto · 720p",
  "Quality · 1080p HD"). On the DOM the renditions are hls.js's levels (a row sets the next level, Auto lets hls.js choose by bandwidth
  and size); on Android media3's video tracks (a track selection override, cleared for Auto). The "4K" / "HD" badge on the settings
  button follows the rendition playing. `.labels` takes `quality` and `qualityAuto` (also on Android and iOS).
