---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The web draws again what reads an `@Observable` model no view local holds: `Store.shared.unread`, `Live.shared.inbox.unread`, `Store.shared.hasUnread` (a computed property) and `Store.shared.label(…)` (a method) read inline in a view's body, a modifier's argument or a body `let` are a reactive region, so the `$get` they read subscribes them, exactly as `let store = Store.shared; store.unread` does. Before, the region was decided by the view's own locals alone, and an inline singleton read was drawn once (an unread badge that never moved). Kotlin already recomposed them (snapshot reads); both have regression tests.
