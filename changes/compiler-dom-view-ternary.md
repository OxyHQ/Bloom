---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the DOM, a ternary of two views as a child (`c ? Text("a") : Text("b")`) is the branch
  `if c { … } else { … }` is: it switches when `c` changes. It was drawn once and kept its first
  view.
