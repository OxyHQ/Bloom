---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `LiveAudioRoom` (the standard library's `LiveAudio`): a live audio room on a LiveKit server over WebRTC. `LiveAudioRoom.join(url, token:, cancellation:, onState:, onParticipants:, onSpeakers:, onError:)` joins with a token the app's backend mints, plays every other participant's audio, and tells the room's state (`.disconnected` once and last), who is in it and who is speaking; `setMicrophone(_:)` publishes or closes the microphone, asking for its permission first (`.on`, `.off`, `.denied`, `.blocked`, `.unavailable`); `leave()` ends it. On the web it runs on livekit-client 2.26.2, vendored (`runtime/web/src/vendor/livekit-client.min.js`, Apache-2.0) and loaded only when a room is joined. Android links no LiveKit client yet: a room there reports `onError` and ends.
