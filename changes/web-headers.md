---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`headers:` in `bloom.json`'s `web`"
---

- `web.headers` (`{ "/sdk/voice-worklets/[...rest]": { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=31536000, immutable" } }`):
  response headers by address, in file-route syntax, for the build's files (`public/` and its own). The Worker and `bloom dev web` add them
  alike to each file served at a matching address with a 2xx or a 304, a more specific address's value of a header over a less specific
  one's; never to a 404 or a page. In place of a Cloudflare `_headers` file. A header the server writes (`Content-Type`, `Set-Cookie`,
  `Location`…) or `web.security` decides is B0811.
