---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`secondaryAction:` with `onSecondaryAction:`, and `persistent: true`, on `toast(…)` and its members"
---

- `toast(…)`'s `secondaryAction:` with `onSecondaryAction:` (a second, quieter answer before `action:`, "Ahora no" beside "Buscarlos")
  and `persistent: true` (no timer until a button, a swipe or `toast.dismiss`) on Android (`ui/Toast.kt`, `ToastAnswers`) and iOS
  (`Nodes/Toast.swift`, `BloomToastAnswers`), as on the web: the two answers a row of their own (subtle and neutral, then solid in the
  accent, compact, 8 apart; after the title, or under the description), in the stack the toast host draws. A toast with only `action:`
  is drawn as before.
