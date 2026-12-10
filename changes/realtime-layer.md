---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Realtime at the root: `SocketIOClient.shared(base)` is the app's one connection per server, its namespaces multiplexed over it
  (`on(_:namespace:)`, `emit(_:_:namespace:ack:)`), each connected with a fresh `auth` (`client.auth`, asked again on every
  connection and after a refusal), the server's heartbeat watched, reconnection with backoff and jitter, a pause after
  `backgroundPause` seconds in the background and a wait while offline (`NetworkStatus.isOnline`), resumed at once.
  Listeners, connection hooks (`onConnection(namespace:connected:disconnected:)`, told whether a connection is a resumption, the
  moment to read again what the events missed) and rooms (`subscribe(SocketIORoom(…), settle:)`: one join for every view that
  wants a key, left with the last, joined again after a reconnection, at most `roomLimit` per namespace) return the call that
  stops them, so a `.task` ties them to a view's life. `decodeSocketIOFrame`, `encodeSocketIOConnect` and
  `encodeSocketIODisconnect` read and write any namespace's frames; `SocketIOTransport` lets a test play the server.
- `LiveCounters`, `LiveList` and `LivePresence`: the stores a live event lands in, ordered by the server's version
  (`liveVersion`), so a snapshot read over HTTP and the events that cross it never double count; `examples/LiveChat` is a chat
  over them (messages merged by id, typing, read receipts, catch-up after a drop).
- `NetworkStatus.isOnline`, and `NetworkStatus.onChange` hears the browser's `online` and `offline`.
