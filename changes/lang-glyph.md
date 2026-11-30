---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Glyph`, an icon of Bloom's set as a value: `struct NoteTip { let icon: Glyph }`, filled with the
  icon's name (`NoteTip(icon: .teamLine)`) and drawn with `Icon(tip.icon)`. Each name is its glyph
  component, imported one per file, so an app carries only the glyphs it names; a name outside
  the set is B0502. It replaces a stored `React.ComponentType` drawn as an icon.
