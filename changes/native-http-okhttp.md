---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin backend: the app has one HTTP client, OkHttp (`BloomHttp.shared`). The standard library's
  HTTP (`--std HTTP`, the data layer) runs on it, and the host's anonymous calls run on its anonymous
  mode (`BloomHttp.anonymous`, `BloomHttp.sendAnonymous`): no interceptors, cookies, cache, retry or
  redirects, a 15 s deadline, and every status but a redirect answered as it came, with
  `Retry-After` read as `@oxy.so/core` reads it. OxyCore's `AuthTransport` rides it on Android
  (`scripts/http-conformance.sh` holds it to the transport's contract against a scripted server).
  `BloomHttp.intercept` (a bench build's fixture answers) lives here too and answers only the data
  layer's requests, never the anonymous mode.
