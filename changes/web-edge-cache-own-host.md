---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The web Worker (ADR 0013) keeps a page in the edge cache under the host it answers, never under `web.documents.host` when it answers another: a beta (`beta.mention.org`) wrote its copies as `https://mention.org/<path>`, in the zone's one cache, where production's pages and cache rules read. Production's key is still the public address its purges name; a beta's copy lives 60 s at most, as no purge reaches it.
