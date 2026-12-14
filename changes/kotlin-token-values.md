---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a token held as a value (returned from a function, chosen by a ternary, held in a `let`) is the runtime's constant for the
  spec's token, as an argument's is: `.xxs` is `Corner._2xs`, never `Corner.xxs`, which no runtime class has. `QRCodeView(style: .dots)`
  compiles on Android again (its finders' corner rung is chosen by a function).
