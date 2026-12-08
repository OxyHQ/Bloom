---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloomc build --lib` leaves the tests out of the library: a `bloom.json` package's `*.test.bloom` files and a test target's files were compiled into the output.
