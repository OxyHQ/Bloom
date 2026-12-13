---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `PosterBadge` (and `DurationBadge`) centres its words in its scrim on the web, Android and iOS: its text's box is its capitals'
  (`.textBoxTrim(.cap)`), padded `xs` all round. On the face's own line the words sat off the scrim's middle (the line's room above
  the capitals is not its room below the baseline, and Android adds its font padding), and the scrim's height followed the face.
