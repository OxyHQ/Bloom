---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- A highlighted menu row, select option or menu row on Android is a translucent layer of the menu's ink over the glass
  (`spec.glass.state`: 10 % at hover, keyboard focus and the chosen row, 14 % pressed; the web's `--state-hover`, `--state-pressed`,
  `--bl-menu-row`, `--bl-menu-row-pressed`; Android's `GlassTokens.StateHover`/`StatePressed`), never an opaque fill, its corners
  concentric inside the menu's padding (the panel's radius less its inset): a select's option no longer has a 10 px corner of its own
  and Android's plate is no grey gradient pill.
