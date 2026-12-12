---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- A DOM module writes the paths of the glyphs it draws in itself (`const RiEditLine = "M…";`) rather than importing them from the
  runtime's glyph table: the bundler keeps each path with the views that draw it. Read by nearly every view, the table was split into
  the chunk every page loads with every glyph the whole app draws (Mention's shell carried 114 KB of paths; its first load is 14 KB
  smaller). A name the table does not hold is still imported.
