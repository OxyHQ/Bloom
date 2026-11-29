---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A view's generic member function (`func pick<T: Equatable>(…)`) declares its constraints'
  witnesses, as a module function does: its body read an undeclared `$w_T_Equatable` while each
  call passed one (`ReferenceError` at the draw).
