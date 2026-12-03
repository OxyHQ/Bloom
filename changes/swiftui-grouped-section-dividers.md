---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Apple grouped sections now honor the shared line, space and hidden separator styles, including the logical leading inset in right-to-left layouts.
- A SwiftUI host can pass an absent child to a compiled optional view slot. Conditional sections now remain absent when their hosted content is nil.
