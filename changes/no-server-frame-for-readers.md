---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A web page never shows a reader a server's page of the app: an origin's first frame (ADR 0013's `body`) is for crawlers and
  readers without JavaScript only. The Worker no longer asks for one to show (`X-Bloom-First-Frame` is gone), wraps the origin's
  `body` in `<div data-bloom-origin-frame>` hidden from every browser that runs scripts (a `<noscript>` style shows it to one that
  runs none), and the runtime no longer holds a frame over the app. On mention.org the owner saw a simplified, SEO version of
  Mention before the app.
