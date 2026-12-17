---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
existing: unchanged
---

- `ErrorBoundary` on Android catches what its content's effects throw (`.onAppear`, `effect { }`, `.onChange`), as the DOM's boundary
  takes an effect's, and draws its fallback in the content's place: `.fallback { context in … }` (`context.error`, `context.retry()`,
  `context.retryCount`) or, with none, the DOM's centred title, message and solid retry button, worded by `.title`, `.message` and
  `.retryLabel` (which `bloom check --platform android` refused before); `.onError` is told once per failure, and a retry draws the
  content anew. Its content is a column, as on the DOM (several children were drawn on top of each other). Before, Android drew the
  content and never the fallback, and an effect's throw was logged (`.onAppear`) or ended the app (`.onChange`). Compose cannot catch a
  throw while it composes: that one still ends the app. A `.task`'s throw is the task's, on the DOM as on Android.
- `ErrorBoundary` builds for iOS: a SwiftUI view cannot fail while it draws (Swift's errors are values), so the boundary draws its
  content, takes its modifiers, and a new `.resetKey` draws it anew. Before, the Swift backend refused it, and a screen with one (a
  feed's rows) did not build for iOS.
