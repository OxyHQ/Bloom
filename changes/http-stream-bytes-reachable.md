---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`HTTPClient.streamBytes`, `HTTPClient.reachable`"
---

- `HTTPClient.streamBytes(method, path, json:/text:, onHead:) { bytes in … }`: a response handed on as it is, whatever its status
  (a local model's stream relayed to the app's server): its status and headers first, then its body as bytes a chunk at a time while
  the request is open, on the web over `fetch`'s stream and on Android over the connection's. A status outside 200–299 streams like
  any other.
- `HTTPClient.reachable(url)`: whether any server answers there at all, what tells "nothing is running" from "a server refuses this
  app" after a request failed. On the web it is a `no-cors` GET, which a browser sends from any origin and resolves once any server
  answered (a request refused by CORS fails exactly like one to a port where nothing listens); elsewhere any status is an answer.
