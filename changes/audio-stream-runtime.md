---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'audioStreamOpen'
---

- The DOM's live audio stream (`audio-stream.ts`, `AudioStream`'s externs: `audioStreamOpen`, `audioStreamStart`,
  `audioStreamPlay`, `audioStreamFlush`, `audioStreamMuteInput`, `audioStreamStop`) and its worklets
  (`audio-stream-worklet.js`); the audio session tells who waits for the sound when its holder lets it go (`whenAudioFree`).
