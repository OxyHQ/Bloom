---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The web's focus ring is the keyboard's alone: the page is marked `data-bl-input="pointer"` on a tap or a click and `keyboard` on a key
  (`input-modality.ts`), and no view is ringed after a pointer, whatever the browser decided (an `SVGIcon` with a press, such as
  Mention's Home mark, showed a square ring after a tap); a text field keeps its own. A pressable paints no tap highlight of the
  browser's, and a ring the browser draws for focus alone (`:focus` with no `:focus-visible`: Chrome's `outline: auto` on a focused
  SVG) is none. The ring is an outline, which follows the view's corners.
