---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- Bloom has one video player on every platform: `Video(…).controls(.automatic)` draws Bloom's controls over the picture on the DOM, Android
  and iOS, ported from the media kit and the original watch player. A scrim over the picture's foot (12% black, and black at 82% fading up
  to nothing at 48% of its height); the speed menu at the top trailing corner (a capsule of the rate, 0.5× to 3×, the accent when it is not
  1×); back ten seconds, the round play button (the text colour's 56 disc, its 28 glyph turning between play and pause, the two shapes of
  the same weight) and forward ten seconds in the middle; at the foot the scrubber (a 4 rail, its buffered part, the fill, the accent and a
  12 thumb while dragged or focused; a slider named "Playback position", its value "1:23 / 3:45") over the time, the length, mute (a
  volume rail beside it under a mouse), picture in picture where the platform offers it and full screen (a wide video turns the phone on
  its side). The controls show while it is paused and hide 3 s after it plays; a tap shows or hides them, a double tap on the picture's
  left or right third skips ten seconds, and on the web Space or K plays and pauses, ← and → skip, F is full screen and M mutes. While it
  waits for data the play button turns to Bloom's spinner (alone over the picture while the controls are hidden); a video that fails
  says "Video unavailable" (with a retry under the controls). `.labels({ … })` words it, `.onTimeUpdate { seconds in }` follows the
  position and `.onEnded { }` runs at the end. A video with no height of its own takes the media's shape once its size is known; under
  the controls it is on black. `.nativeControls(true)` is the browser's own on the web.
- A browser that refuses to start a video (a sound it was not asked for) leaves its `VideoPlayer` paused, not playing; the browser draws
  no cast button over a video; a floating layer (a menu) opened while an element is full screen is drawn in it.
