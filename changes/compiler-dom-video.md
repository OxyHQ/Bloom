---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `Video(url:poster:)` and `VideoPlayback` (were B0960) and a video's own
  modifiers; `Video(player:)` is B0960 naming it. A node held by a `let` is found by its checked
  view kind, so its node-own and undrawn modifiers are checked there too.
- The noreact bench's React build hands the language's video pool expo-video's web players on a
  page that draws a video, as an app's Metro bundle does.
