---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'AmbientField({ input, output })'
---

- The DOM's `AmbientField` takes `input` and `output` voice levels: each blob's colour is drawn in a swell (`.bl-ambient-swell`) that the
  level, eased in CSS (`--bl-ambient-level`), swells and a 900 ms pulse beats while there is a voice (`data-live`).
