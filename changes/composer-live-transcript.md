---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`Composer($draft, { recording: true, transcript: heard })`'
---

- A pill `Composer`'s recording row shows the words heard so far: `transcript: String` (a dictation's stream; empty draws nothing),
  after the wave on one muted line, its newest words in view while the oldest go out at the start. With words the wave keeps 12
  marks (72) and the words take the rest of the row. On the web and Android; SwiftUI does not draw the recording row yet.
