---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `OpenerPage` (standard library, `Browser`): the other end of a `PopupWindow`, beside `EmbeddingPage`. A page opened as a popup
  knows whether it has an opener (`OpenerPage.hasOpener`), answers it once with a JSON message at exactly one origin
  (`OpenerPage.answer(_:to:)`: never `*`, never an opaque `null` origin; a second answer is refused) and closes its own window
  (`OpenerPage.close()`): an identity provider's `response_mode=web_message` and its approved screen closing itself. No opener off
  the web: Android and iOS answer false and close nothing.
