---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`NavigationStack(beside:)`'
---

- `NavigationStack(root:, beside: [Route…])`: a route drawn beside the screen that opened it, through the beside sheet's panel (the
  same as `.sheet(…, { beside: true })`): where the stack has room for a 480 opener, the gap and a 320 companion (a window of at least
  1024 by 512), the trailing companion with no scrim, its opener shrinking in flow and keeping its state; where it has none, an
  ordinary pushed screen, never a sheet. Its address and history entry are its own, Back returns to the opener, a resize moves it
  between the two, and a direct link with no opener shows it on its own. The web and Android draw both presentations; iOS pushes it.
