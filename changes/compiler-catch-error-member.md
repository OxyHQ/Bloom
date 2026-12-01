---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A member named `error` is read and written through implicit `self` in a method that has a
  `do`/`catch`. Before, the catch's implicit `error` hid the member in the whole method, which gave
  B0202 "cannot find `error` in scope" on `error = …` in the `do`. A catch's error, Swift's
  implicit `error` or a named `catch let e`, is now a name of its own body alone.
- Kotlin: a struct with no fields is constructed as the `data object` it's emitted as
  (`throw BloomError(Failure)`). Before, the emitted `Failure()` didn't compile.
