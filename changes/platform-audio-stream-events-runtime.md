---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'audioStreamMuteOutput'
---

- The DOM's live audio stream says why it ended (`audioStreamOpen`'s `onStopped`: `requested`, `routeLost` when the microphone's
  track ends, `failed` when a worklet fails or the system closes its context) and mutes the call's sound in its playback worklet
  (`audioStreamMuteOutput`).
