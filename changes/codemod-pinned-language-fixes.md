---
package: '@oxy.so/bloom-language-codemod'
bump: patch
section: Fixed
---

- A platform condition on `cursor` (`web:cursor-pointer`) wrote `.when('web', v => v.cursor('pointer'))`, which the compiler rejects (a variant cannot change `.cursor()`). The cursor is drawn on the web alone, so it is written as `.cursor('pointer')`; and what a held condition cannot change is read from the spec (`variants.held.except`).
