---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom ir --out` writes the generated `Routes` module (`Routes.blir`): a module of types only lowered to no function, so it was left out while the app's modules name `Routes.Route` (a fresh `bloom new` app). Such a module now declares its types with their layouts.
