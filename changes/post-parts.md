---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomSocial's `PostParts` ([docs](../docs/post-parts.mdx)): a post row's thread line as Threads draws it, in pure flow. `ThreadHead`
  (the avatar's column, the 2-wide line in the border's colour from under the avatar to the row's foot while the thread goes on,
  and a nested reply's elbow), `ThreadBlock` (a block in the text's column with the line beside it) and `ThreadBleed` (a block
  that places itself, a media strip beside the line or across the row), over `ThreadMetrics`; every part a row whose line column
  stretches with it, on the web, Android and SwiftUI.
- BloomSocial's `Poll`: a post's poll as Threads draws it: 44-tall rows pressed whole to vote, then filled to their shares (Bloom's
  `Meter`), the leaders in the primary's subtle tone, the reader's choice checked, a muted line under them.
