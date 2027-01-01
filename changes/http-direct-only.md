---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `HTTPClient.send(…, directOnly: true)` keeps a request at its original endpoint, including after an authorization refresh. It refuses to forward private headers or a request body to a redirect target.
