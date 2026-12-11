---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `ParentWindow` in the standard library: the page that frames this one, the page side of a `WebContent` line.
  `ParentWindow.listen(allowedOrigins:_:)` hears the parent's messages from exact listed origins only (the source must be the
  parent window), `ParentWindow.post(_:to:)` posts JSON to one origin (never `*`), and `isFramed` says whether a parent frames
  the page. Messages travel as JSON text, which `WebContent`'s `onMessage` reads on every platform. Android and iOS have no
  parent window: nothing is framed there.
