---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`SocketIOClient.emit(…, attachments:)`, `onBinary`, `binaryAck:`"
---

- `SocketIOClient` sends and hears Socket.IO's binary attachments (its binary events and acks), which Gemies' server reads for a
  local model's relay: `emit(name, data, attachments: [bytes])`, `data` holding `socketIOPlaceholder(0)` where a server's socket.io
  reads the first attachment as a `Buffer`, sends the event's frame and each attachment's bytes together (waiting whole for the
  namespace's connection); `onBinary(name) { data, attachments in … }` hears an event with the attachments it carried, once all of
  them have arrived, and `binaryAck:` an answer's. `on` and `ack` hear only what carried none, as before. Bytes are `[Int]`, each 0
  to 255. On the WebSocket each attachment is a binary message; over long-polling, Engine.IO's text form, `b` and its base64
  (`engineIOBinaryFrame`, `engineIOFrameBytes`); `decodeSocketIOFrame` reads a binary frame's `attachments` and
  `encodeSocketIOEvent(…, attachments:)` writes one.
