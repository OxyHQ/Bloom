---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: a struct that keeps an `HTTPClient` is `Sendable`, as the runtime's client is, so a main-actor caller hands it to an async function without "sending … risks causing data races" (OxyCore's `HttpAuthTransport` from OxyNativeHost's sign-in, which stopped Gemies' iOS build).
