---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `HTTPClient` takes an authorizer and a 401 hook, so a bearer that expires no longer has to sit in `headers`
  (Mention's G13): the chain
  `.authorizing { request in await session.authorization() }` and `.whenUnauthorized { await session.refresh() }`.
  The authorizer is asked for the `Authorization` value of every request (`HTTPRequestInfo`: its verb and URL); `none`
  leaves the client's headers as they are, a value replaces the client's `Authorization` header. On a 401 the hook runs
  once and, when it answers `true`, the request is sent again with the authorizer asked anew; `false`, or a second 401, is
  the `HTTPError`. `send` and `stream` retry (a 401 has delivered no chunk), `upload` only authorizes. Both Kotlin and the
  DOM compile the one `HTTPClient` in the standard library, held by a JVM conformance against a local server and by jest.
  `HTTPClient` stays `Equatable`: two clients are equal when they share the same `HTTPAuthorization`
  (a class, so a closure's identity). The Swift runtime's `HTTPClient` has neither yet.
