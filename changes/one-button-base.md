---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- Every Button stands on one base, on the web, Android and iOS: the glass of the toolbar's buttons and of `ButtonGroup`, with its light
  rim as the hairline. Its style and tint choose only the glass's tint and the label's ink: `glass`, `outline` and the neutral tone are the
  neutral glass, `subtle` the glass in the tone's soft colour, `solid` and `glassProminent` the glass in the tone's colour, `.colors(…)`
  and `.inverted()` the glass in their fill; `plain` has no base. The solid material and the outline's one-pixel border (#2016) are gone
  from Buttons, Chips, `FollowButton` and `SocialButton`.
- `FollowButton` is `subtle` in the `accent` tone by default (the theme's soft tint), and Following is the neutral glass, as Edit Profile
  is; it was `support`, and Following darkened its fill.
- `bloom check` rejects a Button given a base of its own (B0500, an error): `.background`, `.border`, `.ring`, `.glass` or `.blur` on a
  Button or a FAB; choose its look with `.tint(…)` (and `.style(.solid)` for the key action).
