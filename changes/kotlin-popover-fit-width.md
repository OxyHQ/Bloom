---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
opt-in: '`Popover(…).frame(width: .fit)`'
---

- Kotlin: a `Popover` with `.frame(width: .fit)` is as wide as its content (at most the window less its gutters) instead of not
  compiling (`bloomPopoverDp(Length.fit)`, which no overload takes). Golden: kotlin_popover_fit_width.
