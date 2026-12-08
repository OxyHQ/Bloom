---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the DOM, `Video(player: player)` with the player in a `@State` (and `Video(url:)` with a URL that is not a literal) draws
  that player: bloomc hands the source as a getter, which the view took for a URL, so it drew a player of its own and the app's
  `<video>` never reached the page (Mention's Clips played nothing, a post's video did not autoplay). The view follows the
  getter when it gives another player. A paging list's `.scrollPosition(id:)` writes back the row's key as `.itemKey` gave it
  (a number stays a number), not its string.
