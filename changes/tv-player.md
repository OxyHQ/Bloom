---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The TV player ([TV](docs/tv.mdx) §4): in the TV bundle a `Video` with controls is driven by the remote. Its picture takes the
  focus; the centre plays or pauses, left and right seek ten seconds, down goes into the control bar (up comes back), and with the
  controls hidden up and down are `.onPreviousVideo` and `.onNextVideo`. The media keys (play, pause, fast forward, rewind, next,
  previous, captions) work wherever the player's focus is, Back hides the controls before it leaves, and its media session is always
  on (the Assistant's "pause" and "next"), its previous and next the app's. No full-screen button: the TV's player is the screen.
