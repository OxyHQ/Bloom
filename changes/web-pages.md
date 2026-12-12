---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `web.pages` in `bloom.json` (ADR 0013, "Pages of their own"): an address answered by an HTML file of the package instead of the
  app, as a sign-in bridge a popup opens, which must not load the app (`{ "/bridge": "web/bridge.html" }`). `bloom build web`
  bundles the file's module scripts (with what they import) and stylesheets into hashed files of the build; the Worker holds the
  page's HTML and answers its address with it, `200`, under the security settings of that address (`web.security.routes`), its
  policy hashing the page's own inline scripts. A page at an address a route of the app has fails the build; `bloom check` names a
  mistake in `web.pages` (B0811).
