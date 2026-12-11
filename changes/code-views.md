---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Code`, `CodeLines`, `Pre` and `CodeBlock` (BloomUI's `Code` module, `import Code`): the kit's code views, ported from its code.
  Inline code in Bloom's monospaced face; highlighted, numbered lines (JavaScript, TypeScript and JSX by `tokenizeCode`, any other
  language plain), wrapped or scrolling sideways, a line's number kept out of a selection; the code card (the card fill, the input
  stroke, a 16 corner) with its header (the language chip, the file name, the diff's counts, Bloom's compact copy button whose glyph is
  a check for 1.6 s after a copy) over the lines. One `.bloom` source draws them on the web and Android. A `Text`'s `.selectable()`
  (and `.selectable(false)`) is drawn by the web, and a `Text` of runs takes `.selectable()` on Android.
