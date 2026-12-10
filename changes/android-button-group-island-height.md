---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a `ButtonGroup` and the `ChromeButton`s in it share one control size (`chromeControl`: 44 in a top toolbar or a floating bottom
  toolbar, 36 elsewhere). Outside a toolbar the group was 36 high around 44-wide glyph segments; a group of one is now the button alone.
