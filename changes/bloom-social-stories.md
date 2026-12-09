---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomSocial (`ui/social`, an optional package an app adds by path), its first module `Stories`: `StoriesTray`, the row of
  avatars in their story rings (the warm gradient while something is unseen, green for close friends, thin grey once seen,
  "LIVE" on the ring's foot, the reader's own "Your story" first), scrolling sideways, its skeleton while loading; and
  `StoryViewer`, full screen, unfolding from the avatar pressed: the segmented progress row, the author row (age, sound, menu,
  close), a tap on the trailing two thirds steps on and on the leading third back, a hold pauses (and hides the chrome), a
  downward drag closes, the people turn as a cube on a phone and slide on a wide window (a 9:16 card on the dark backdrop with
  arrows, ← → Space). Pictures (cover, or whole over their blurred copy), videos (their own length) and words on a colour, with
  overlays placed by fractions; the reply field with quick reactions, like and share, or "Seen by" on the reader's own. The app
  passes `[StoryUser]` and hears back through `onSeen`, `onReply`, `onReact`, `onLike`, `onShare`, `onMenu`, `onViewers`,
  `onOverlay` and `onClose`; nothing reaches the network. Making a story is native only (`STORY_CREATION`, a platform file): the
  web views, replies and reacts. `examples/Stories` tries it out.
