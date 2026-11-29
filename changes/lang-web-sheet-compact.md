---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- The web stylesheet is generated compactly, as one template per property plus the values that
  fill it. `web-classes.ts` expands it once, on the first view styled on the web, into the same
  sheet and class table as before, character for character (`generate.mjs` checks this, and so
  does a digest test). The table drops from 274 KB to 31 KB (67 KB to 5 KB gzip).
- Android and iOS no longer bundle the web stylesheet at all (`web-classes.native.ts`): every
  reader of it is web-only.
