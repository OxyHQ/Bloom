---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A web build's page and runtime never read the document's `<base>`: the head names the routes' chunk file under the app's base and resolves the
  strings' catalogs against it, and the runtime resolves a route's chunks, a picture the app packs (`App(resources:)`) and a relative
  `Image("assets/logo.png")` against the app's base (`--base`). A page served without `<base>` (a sensitive one, `base-uri 'none'`) loads
  everything at every address, `/mcp/link` included.
