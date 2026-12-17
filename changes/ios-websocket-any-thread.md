---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
opt-in: "`WebSocket.connect`, `send`, `sendBytes`, `isOpen`, `close` from code that is no actor's, on iOS"
---

- iOS: `WebSocket` is used from any code, as on Android and the web: `connect`, `send`, `sendBytes`, `isOpen` and `close` are no longer
  the main actor's, so a program's value type (written `nonisolated` by the Swift backend, Gemies' `VoiceTransport`) opens and uses
  one, and an `AudioStream`'s `onFrame` sends its frame from the capture's thread. The events still arrive on the main thread.
