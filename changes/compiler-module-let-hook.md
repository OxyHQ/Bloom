---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A hook bound at module scope (`private let useTextStyles = createTokenStyles { t in … }`) and
  called in a view runs on every render. bloomc's memo cached the call behind its sentinel, so it
  ran on the first render only: the styles kept the first theme after a theme or scope change, and
  a hook with state would break React's hook order. A module constant named `use[A-Z]…` is now a
  hook, as a module function of that name is (B0420 outside a view member).
