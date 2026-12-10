---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `WebContent(url:channel:allowedOrigins:permissions:title:onMessage:onLoad:)` and `WebContentChannel`: a third party's page
  inside the app (a payment provider's card fields, a hosted widget) with an origin-checked message line both ways
  (`channel.post(message:)`, `onMessage`). The web draws a sandboxed `<iframe>` (scripts, forms and popups; its own origin only
  when it is not the app's; no top navigation unless `.topNavigation`; `allow` scoped to the page's origin, `[.payment]` for a
  wallet's sheet; nothing inline, so a CSP that lists the provider in `frame-src` hosts it); Android a platform `WebView` with
  no JavaScript interface, no file or content access and the platform's web message channel. The line back is off until
  `onMessage` is given; `https:` only (`http:` for this machine).
