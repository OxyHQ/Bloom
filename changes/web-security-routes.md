---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `web.security.routes` in `bloom.json` (ADR 0013): a policy per route in the Worker `bloom build web` writes. An address in file-route
  syntax (`/login`, `/devices/[id]`, `/docs/[...rest]`) to what its pages change of the app's `web.security`: `sensitive`, `webAssembly`
  and `trustedTypes` replace the app's, its sources (`connect`, `images`, …) are added to the app's. The most specific route that
  matches an address decides its page's Content Security Policy and headers; every other address keeps the app's. An identity
  provider's sign-in pages (`{ "/login": { "sensitive": true } }`) live in an app with a normal policy. `bloom check` names a mistake
  in a route (B0811).
