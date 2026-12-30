---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- The web's edge Worker tells the document origin the reader's country (ADR 0013, "Edge identity"): with the Worker secret
  `BLOOM_EDGE_KEY`, each origin request also carries `X-Bloom-Client-Country`, Cloudflare's `request.cf.country` for the reader
  (`XX` and `T1` as Cloudflare says them; none when the request has no country), and a reader's own value is dropped with the other
  `X-Bloom-*` headers. An origin that does not read the header sees no difference; without the secret nothing is sent.
