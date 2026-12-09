---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A paused `Video` keeps its paused frame on the DOM, Android and iOS: the poster shows only before the first frame is decoded (and
  under a failure's message), never over a video that has played. Android keeps the decoder (and its surface's frame) of a video
  paused in front until another player that starts takes it or the view leaves the front; nothing is loaded again on a pause.
