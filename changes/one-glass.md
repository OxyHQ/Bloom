---
package: '@oxy.so/bloom-language'
bump: minor
section: Breaking
---

- Glass is one new system (ADR 0014, `docs/glass-material.md`): `glass(view, options)` makes every glass (glass buttons, `ButtonGroup`, the
  bottom bar, `.glass()`, `.blur()`, menus, popovers, list boxes, hover cards, date pickers, sheets, dialogs, a search's plate), one rule
  draws it (`.bl-glass`: the body frosts and on Chromium bends at its rim, the rim is a specular line lit from the top left that follows the
  shape, a soft shadow outside), its look is the theme's `--glass-*` tokens. Removed with no alias: the kit's material rule (its live and
  baked presentations, the edge light's second backdrop and its top-and-bottom masks), `bl-live`, `.bl-blur`, `--bl-backdrop`,
  `--bl-own-backdrop` and every `--bloom-surface-filter`, `-highlight-filter`, `-edge-glow`, `-corner-y`, `-presence`, `-solid` variable.
  The flat material (`.bl-material`) is its fill alone: solid, subtle and outline buttons, switches and fields lose the edge light they
  borrowed from the glass.
