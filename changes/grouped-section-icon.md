---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `GroupedSectionIcon(.glyph).tint(.success)` draws on the web and on Android: a grouped row's decorative badge, the tone's solid fill
  on a 28 disc with the glyph (16) in that fill mixed 60% toward black, as the old kit's `GroupedSectionIcon`. The spec had it and
  both renderers refused it, so apps drew the disc by hand (oxy's `AccountRowIcon`).
