---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The player's settings (`Video(…).controls(.automatic)`) have Loop, a checked row that turns the player's own loop on and off (the
  video starts again at its end, so nothing plays next), and a Sleep timer submenu after YouTube's: Off, 10, 15, 20, 30, 45 or 60
  minutes (written in the reader's language, `15 minutes`), or the end of the video. When its minutes run out the video pauses; at the
  end of the video it ends there and the app's next video (`.upNext`) is not offered. On the DOM and Android; `.labels` takes `loop`,
  `sleepTimer`, `sleepTimerOff` and `endOfVideo` (also on iOS).
