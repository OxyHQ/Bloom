---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The spacing scale has a step at 48, `4xlPlus` (`.xxxxlPlus` in Swift-style code), the 8-point rung between `4xl` (40) and `5xl`
  (60): a page's foot (Oxy Accounts' signed-out page ends 48 above the window's bottom). A padding, a gap or an inset written as
  `"48"` is B0511 with `.xxxxlPlus` as its fix; the web's `space` table, Android's `Space._4xlPlus` and iOS's `Tokens` carry it.
