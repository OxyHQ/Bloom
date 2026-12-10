---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- SwiftUI: `Avatar(url, { name: n, initials: i })` passes the fallback disc's name and initials to the runtime's
  `Avatar`, as the Kotlin backend does (it stopped the build at "a record literal not typed by a struct").
