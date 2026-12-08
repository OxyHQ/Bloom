---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom lsp` answers `bloom/routes` (`{ uri }` of a package or one of its files): the app's routes from its `Routable`
  enum, the file routes' generated one or a hand-written one, each with its case, values, address (`/`, `/p/:id`,
  `/@:handle`, `/search/:query?`), redirect and where it is written (its file of `app/`, or its case's line). The VS
  Code extension shows them in the **Bloom Routes** view: a click opens the file, its buttons open the route in the
  browser through the dev server, in the preview, or copy its address.
