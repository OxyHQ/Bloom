---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- A floating panel's glass (a menu, a submenu, a hover card, a popover, a select's list, a context menu, a date picker, a dialog, a sheet)
  is clearly more opaque and more blurred, on the web and Android: its veil is 85 % light and 78 % dark (was 50 % and 40 %) and its
  blur 10 dp (`spec.glass.overlay.blur`, the web's `--glass-overlay-body`, Android's `GlassTokens.OverlayBlurDp`; was the island's
  5 dp), so a Follow button or text behind it no longer shows through. A bar's islands and toolbars keep their glass.
