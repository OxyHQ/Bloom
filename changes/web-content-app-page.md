---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `WebContent(…, appPage: true)`: a page the app serves itself, from its own origin (the small page that mounts a payment
  provider's fields), keeps that origin on the web instead of an opaque one, so its messages reach `onMessage`, it keeps its
  storage and what needs the top page's origin runs inside it (a wallet's pay sheet in the provider's fields). Off by default:
  a page of the app's origin is still framed opaque unless the app says it is its own.
