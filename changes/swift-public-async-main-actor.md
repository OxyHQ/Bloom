---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: a public async function that is the main actor's says `@MainActor`, so a module that calls it with a closure compiles on Xcode 26 (Swift 6.3 does not see another module's default isolation when it checks what a call sends; Gemies' chat turn stopped its iOS build).
