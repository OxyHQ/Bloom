---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `HTTPClient.download(_:query:name:type:cancellation:)`: a `GET` saved as a file the person keeps (a PDF, an export)
  without its bytes crossing into Bloom as text. It goes with the client's headers and authorizer and refreshes once on a 401, as
  `send` does; the web downloads the body as a `Blob` under `name`, Android streams it to the cache, asks where to keep it (the
  Storage Access Framework's create-document) and copies it there. True once saved, false when the person backs out; a status
  outside 200–299 throws its `HTTPError` and saves nothing. An Android app that compiles HTTP now registers the activity's results.
