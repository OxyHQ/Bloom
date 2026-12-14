---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `HTML` in the standard library: `sanitizeHTML(_:policy:)` reads HTML from a stranger (a mail's body) the same on every platform and
  makes it a `SafeHTML` (an allowlist of elements and attributes; scripts, handlers, forms, frames and foreign content gone; links only
  http(s), mailto, tel or `#`; every remote picture through the policy's image proxy; stylesheets that could run or load something
  unrouted dropped), and `HTMLContent(content:label:)` draws it in the theme: in a shadow root built node by node on the web, in a
  `WebView` with JavaScript off that loads only the routed pictures on Android. Held to XSS and tracking vectors
  (`compiler/crates/bloomc/tests/html-package`).
