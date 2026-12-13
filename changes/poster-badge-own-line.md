---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `PosterBadge` (and `DurationBadge`) sets its own line: `xs` text on a 16 line, one line. With the face's own line its words sat off
  the scrim's middle where that line is not even round them (Android lays an unset line out with the face's font padding), and the
  scrim's height followed the face; a set line is centred round the words on the web, iOS and Android alike.
