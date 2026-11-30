---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's failable `URL(string:)` in the standard library: the URL, or `none` where the text is
  not an absolute one, where JS's `new URL(s)` throws. `URL(job.url).pathname` is
  `URL(string: job.url)?.path ?? ""`.
- `@Environment(\.openURL) private var openURL` (SwiftUI's `OpenURLAction`) is a
  `(URL) -> Void` that opens a link with the system: `openURL(url)` in place of React Native's
  `Linking.openURL`. It needs no hook and is the same function in every render.
  `openURL(url) { accepted in … }` (SwiftUI's `callAsFunction(_:completion:)`) is told whether
  the system opened it: `false` when nothing could, an error path's cue.
