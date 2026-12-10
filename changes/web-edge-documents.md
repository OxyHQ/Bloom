---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom build web` writes the app's Cloudflare Worker, `.bloom/dist/web-worker/index.js` (ADR 0013): every address that is no file of the build is the page with its status from the app's routes (a real 404 for an address no route has), and with bloom.json's new `web.documents` the page carries the document origin's head, structured data, first frame and status, its redirects, robots.txt and sitemaps relayed, kept at the edge under its public address. `web.redirects` answers addresses that moved with a 301. The app's `wrangler.toml` points `main` at it.
