---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `SocketIOClient` speaks Engine.IO's transports as the standard client does (`transports: ['websocket', 'polling']`, now its default `SocketIOTransport.engine()`): a WebSocket first and, where it closes before the server says anything (a server with no WebSocket upgrade, such as a local Bun dev server, or a network that blocks it), HTTP long-polling over `HTTPClient`, which probes a WebSocket on the same session (`2probe`, `3probe`) and moves to it (`5`) once the poll in flight has come back, the frames that waited sent after the move. After a WebSocket that failed, the transport's next connections start with polling. `.webSocket` keeps the WebSocket alone; `EngineIOSocket` and `EngineIOPolling` are what a test hands in. `HTTPClient.send` takes a plain `text:` body. Web and Android.
