---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `--renderer dom` lowers `Menu`, `Item` and `Section` and their own modifiers (`Submenu` and
  `.actions` stay B0960), and a `Glyph` value in a module built for the DOM is the DOM's glyph
  (`/dom/glyphs`), not Bloom's React icon. A test holds every node and modifier the emitter lowers
  to an export of the runtime.
