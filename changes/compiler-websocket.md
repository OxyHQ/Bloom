---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The standard library has `WebSocket`: `WebSocket.connect(url, headers:, protocols:, cancellation:, onOpen:,
  onMessage:, onBinary:, onClose:, onError:)`, `send`, `sendBytes`, `close(code:reason:)` and `isOpen`, over
  the platform's own `WebSocket` on the web and in Node and over OkHttp on Android (the app's build file takes
  OkHttp only when the program uses the module). A connection that ends is over: reconnecting is the
  program's, with the wait `WebSocketBackoff` gives (`WebSocketBackoff.realtime`: 1 s doubling to 30 s, ±50 %).
  `cancellation: Task.signal` closes it when the `.task` leaves. A browser cannot send headers: `connect`
  with any reports it as an error and does not connect.
- `TaskSignal` on Android can be listened to (`onAbort`), as the web's `AbortSignal` is.
