---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Video(…).startAt(seconds)` starts a video at a time (a link to 1:23, a timestamp in a description), applied before it loads; a
  new value moves it there, playing or not. Web, Android, iOS. A `VideoPlayer`'s `seek(to:)` before the player has a decoder or a
  length is kept and is where it starts (on the DOM it waits for the length instead of being lost to the load).
