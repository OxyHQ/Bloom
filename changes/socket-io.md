---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `SocketIOClient`: a Socket.IO client written in Bloom over `WebSocket` (Engine.IO v4 on the WebSocket transport, the default
  namespace, events and acknowledgements, the heartbeat, reconnection with `WebSocketBackoff`), with its frames read and
  written by `decodeSocketIOPacket` and `encodeSocketIOEvent`. It comes from PeablePay, where it was checked against
  Peable's gateway.
