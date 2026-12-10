---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The web's edge Worker tells the document origin who is asking (ADR 0013, "Edge identity"): with the Worker secret `BLOOM_EDGE_KEY`, each origin request carries `X-Bloom-Edge-Key`, `X-Bloom-Client-IP` (the reader's address) and `X-Bloom-Verified-Bot` (the zone's verified-bot header named by `BLOOM_EDGE_BOT_HEADER`, else `request.cf.verifiedBotCategory`), and a reader's own `X-Bloom-*` headers are dropped. A page served with its document says `X-Bloom-Edge-Cache: hit|stale|miss|bypass`, which is how a purge of its public address is confirmed.
