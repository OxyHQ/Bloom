---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`HTTPClient.streamBytes`, `HTTPClient.reachable`, `SocketIOClient.emit(…, attachments:)`, `onBinary`, `binaryAck:` on iOS"
---

- iOS: the Swift runtime has #2176's calls, as the web and Android do: `HTTPClient.streamBytes` (the head, then the body as bytes
  whatever the status, over URLSession), `HTTPClient.reachable` (any answer, a redirect unfollowed, nothing of the app's sent), and
  Socket.IO's binary attachments (`emit(…, attachments:)` with `socketIOPlaceholder`, `onBinary`, `binaryAck:`, binary events and acks
  read whole once every attachment arrived, Engine.IO's `b`+base64 frames sent as binary WebSocket messages).
