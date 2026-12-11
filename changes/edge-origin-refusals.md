---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The web Worker answers a page whose document origin refuses it (a limiter's 429, a 401, a challenge's 403, a document
  that does not parse) with a 503, `Cache-Control: no-store`, the origin's `Retry-After` (else 30) and `noindex`, never
  the build's empty page with a 200, which search engines read as the page. A page the edge keeps outlives its lifetime
  within the origin's `stale-if-error`, served only while the origin fails (`X-Bloom-Edge-Cache: error`), so a release
  of the origin or a limiter shows readers and crawlers the last page instead of a 503.
