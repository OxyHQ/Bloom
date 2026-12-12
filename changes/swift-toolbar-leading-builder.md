---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: `.toolbarLeading { … }` written as a builder (its controls chosen by an `if`) compiles: TopToolbar takes it as `.toolbar { … }` already did, and the Swift backend hands it a view builder. It was a plain closure SwiftUI could not take as a view ("type '() -> ()' cannot conform to 'View'", Gemies' exchange, which stopped Gemies' iOS build).
