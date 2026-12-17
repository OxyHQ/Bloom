---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`Icon(.whatsapp.brand)`'
---

- `Icon(.whatsapp.brand)`: a brand's mark of the icon set drawn in its brand colour, as the brand's own logo is: its filled form in the
  colour Bloom's `runtime/icons/glyphs.txt` declares with the glyph (`whatsapp … brand=#25D366`, `telegram … brand=#26A5E4`), the same
  in light and dark, on the web, Android and iOS (it reads as `Icon(.whatsappFill).foreground(Color(hex: "#25D366"))` on every
  backend). A ternary of marks takes each its colour (`Icon(telegram ? .telegram.brand : .whatsapp.brand)`). The app never writes the
  colour. Every other glyph, and a mark without `.brand`, still follows the theme's ink; `.brand` on a glyph with no brand colour or on
  a control's glyph (`.icon(…)`) is B0502.
