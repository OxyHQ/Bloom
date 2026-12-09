---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom check` holds a package to every platform its manifest lists (a library's `platforms`, all
  three when it lists none): the web's files as the DOM build compiles them (B0960, B0961), and the
  program the Compose and SwiftUI backends emit, as `bloom build android|ios` would before Gradle or
  Xcode. Before, what a platform could not draw showed only in `bloom test`, `bloom build` and the
  dev server, so a package that passed `check` broke its apps. `--platform web,android,ios` picks
  the platforms; each one's result is cached.
