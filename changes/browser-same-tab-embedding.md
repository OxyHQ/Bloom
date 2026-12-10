---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Browser.open(_:target: .sameTab)`: the web leaves the app for the address in this tab (a checkout handing the payer on to
  the merchant's `success_url`); a script address never navigates. Android opens a Custom Tab, as `.newTab` does.
- `EmbeddingPage`: a page drawn inside another page's frame talks to it (`isEmbedded`, `post(_:to:)` at exactly the origin
  given, never `*`, and `next(from:cancellation:)`, which hears only the parent window and only the origins named), for an
  embedded checkout's `ready`, `resize` and `complete` and the host's restyle. Off the web it is not embedded.
