---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the DOM, the name an `if let x = v` binds keeps the value the arm was drawn with once `v` is none (`$unwrapped`): whatever still runs in the leaving arm (a cleanup, a task's cancellation, a closure called after) read `x` as `undefined`, so a child typed as holding a value crashed on its first field as the branch unmounted.
