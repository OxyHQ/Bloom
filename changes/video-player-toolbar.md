---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- Bloom's video player (`Video(…).controls(.automatic)`) is built on Bloom's toolbar and its islands of glass on the DOM, Android and
  iOS, after YouTube's player. In the middle of the picture nothing stays but Bloom's spinner while it waits for data: a tap or a key
  pulses the glyph of what it did there (scaling up as it fades, 450 ms), and at the end the round replay button waits; at the foot, 12 in from the sides, the progress bar (a segment per chapter 2
  apart, the played part in the tint, the buffered part lighter, a 12 knob at the playhead; under a mouse a bubble with the time and the
  chapter) over a floating `BottomToolbar`: play / pause and the speaker (its volume rail under a mouse), each a round island, the time
  ("0:07 / 6:14", a group holding a text), the chapter pill (its title and a chevron, listing the chapters) and one group with the
  autoplay switch, captions, settings (the speed; a "4K" / "HD" badge from the picture's height), AirPlay on iOS, picture in picture
  and full screen. Each shows only where the platform and the media have it. A player under 600 wide draws play, the speaker, the time,
  the chapter pill (from 360), settings and full screen, and its settings hold what the toolbar left out. The scrim is only under the
  foot. A tap on the picture plays or pauses it and shows the controls (a double tap on a side third still skips ten seconds; a tap in
  the middle never waits), a mouse's double click is full screen, and each button's hint names its key as the platform writes it (C is
  captions, I picture in picture). While it waits for data Bloom's spinner sits in the middle (after 400 ms, so a quick load never
  flashes it) and in the play island, which takes no press then. A browser that refuses to start it with sound starts it muted, with
  "Unmute" in the speaker's island.
- `.chapters([VideoChapter(title:start:)])` gives a video its chapters; `.autoplayNext($on)` adds the autoplay switch (the app keeps
  the value); `.upNext(VideoUpNext(title:poster:))` and `.onAutoplayNext { }` offer the next video: at the end, with the switch on, its
  card counts down five seconds round a play button and the app goes there; Cancel leaves the replay. `.labels` takes `settings`,
  `captions`, `captionsOff`, `chapters`, `autoplay`, `cast`, `upNext`, `cancel`, `replay` and `playNext`.
- The toolbar's islands gain the pieces the player needed, for every app (`docs/toolbar-contract.md` §7): `ButtonGroup(…).size(.floating)`,
  a glyph segment that is a square (a group of one is a round island), a menu's button as a segment, a text as a pill of words, a switch
  as a segment with a glyph in its knob (`thumbIcon`), a badge on a glyph button (`badge`), and a hidden segment that takes no room and
  no hairline; Kotlin's `GroupText`, `ChromeButton(badge:)` and `Toggle(thumbIcon:)`, SwiftUI's `ToolbarText` and `.bloomBadge`. A
  hidden menu row takes no room.
