---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: "`secondaryAction:` with `onSecondaryAction:`, and `persistent: true`, on `toast(…)` and its members"
---

- `toast(…)` asks with two answers and waits for one: `secondaryAction:` with `onSecondaryAction:` is a second, quieter button before
  `action:` (the old kit's `cancel`: "Ahora no" beside "Buscarlos"), the two a row of their own (subtle and neutral, then solid in the
  accent, compact, 8 apart; after the title, or under the description), each running and taking the toast away; `persistent: true`
  keeps the toast with no timer until a button, its dismissal or `toast.dismiss` takes it away. On the DOM (`$toast`, `toast.ts`), in the host
  that draws the toasts (`.toastHost()`). A toast with only `action:` is drawn as before.
