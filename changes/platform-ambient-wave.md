---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'AmbientField({ input:, output: })'
---

- `AmbientField` answers a voice: `input` and `output` (0 to 1, `AudioStream.inputLevel` and `outputLevel`) give the louder of the
  two, eased as Gemies' meter is (60 ms up, 200 ms down), which swells each blob by its reach, beats it on a 900 ms pulse,
  brightens it by half again at most and keeps the field drifting while there is a voice, as Gemies' original `AmbientField.tsx`
  and `useAmbientWave` did. At silence nothing changes. Kotlin, SwiftUI and the DOM draw it (the DOM eases the level and runs the
  pulse in CSS: `--bl-ambient-level`, `--bl-ambient-pulse`).
