---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A floating panel (a menu, a popover, a hover card, a select's list, a date picker, a dialog, a sheet) is the glass at its `overlay` level:
  the same blur, levels and rim under a more opaque veil of the theme's background (`spec.glass.overlay`: 50 % light, 40 % dark, against a
  bar island's 20 % and 12 %), so what it holds reads over busy content. Web `--glass-overlay-veil` (`glass(e, true, 'overlay')`,
  `data-bl-glass="overlay"`), Android `GlassTokens.OverlayVeil*` (the menu, the dialog, the sheet, the popover and the anchored menu), iOS
  `.glass(.overlay)` (a detached sheet).
