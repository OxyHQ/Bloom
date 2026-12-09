---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `present(route)` and `complete(value)` in the standard library's navigation: a screen opened to choose
  something hands its choice back to the screen that awaited it (`let files: [FileRef]? = await
  present(Route.filePicker)`), as SwiftUI's presented flows and Expo's awaited routes do. Any other way the
  screen closes (Back, a drag, the backdrop, Escape, `dismiss()`, a replace) returns `none`. Drawn by the
  DOM's navigator and Compose's navigation alike.
