---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `web.staticDocuments` adds public HTML and JSON-LD from package files to fixed app routes at build time. The generated Worker keeps the app, its metadata and its indexing and security policies.
- `web.noindex` now also accepts `{ "paths": ["/account"], "follow": false }` for `noindex, nofollow` on selected app routes and app 404s. A list keeps its previous behaviour.
