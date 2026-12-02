---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the DOM, `Icon(on ? .volumeMute : .volumeUp)` follows `on`: the glyph is a getter the node
  binds. Where Bloom's TS types resolve (a package with Bloom in its `node_modules`), a glyph
  component's type is a component's, so the argument was drawn as a child once and kept its first
  glyph (the post row's mute button). An icon node's glyph is now always its value.
