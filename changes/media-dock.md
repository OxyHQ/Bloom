---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The shell's media dock (BloomUI's `MediaDock`, the original Mention Watch dock): a page hands its playing `VideoPlayer` to
  `MediaDock.shared.keep(…)`, and once its page is covered (or has scrolled the picture away) on a window with the context
  column, the same player plays on in the column's last item, under the widgets and held at the window's foot (sticky), with
  its title, author, expand (back to its page, where it is) and close; a narrow window has no dock and pauses it.
  `VideoPlayer.keepAlive(_:onSuperseded:)` keeps a player alive: never another player's decoder, outside the pool's bound, left
  playing by a covered screen, and told when another video starts with its sound. On the web the one `<video>` element moves to the
  latest view of its player (the same decoder, position and buffer) and slides there from where it was; on Android the next view
  of a kept player takes up its media3 player as it is.
