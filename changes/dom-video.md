---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime draws `Video(url:poster:)` and `Video(player:)` and the pool under the standard library's `VideoPlayer`
  (`@oxy.so/bloom-language/video-view`: `videoAttach`, `videoPlay`, `videoPause`, `videoSeek`). The players are `<video>`
  elements and the pool keeps one decoding by default, as Kotlin's and the React path's do: a player that starts takes the
  decoder of the one that played least recently, which keeps its position. `.muted()`, `.loops()`, `.autoplay()` (plays while
  at least 60% of it is on screen, pauses off it: an observer, nothing measured), `.contentFit`, `.videoGravity`,
  `.controls`, `.nativeControls`, `.allowsPictureInPicture` and `.poster` were B0960 or a build error. Its CSS is in a page only
  when it draws one. The HLS (`.m3u8`) source plays where the browser plays it itself.
