---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `App(fonts:)` is the DOM build's too: the app's `.ttf` and `.otf` faces (`InterVariable.ttf` or `Inter.ttf`,
  `BlomusModernus-Regular.ttf` and `-Bold.ttf`) are copied to `fonts/` in the build and declared as `@font-face`, the
  display face only where the page names it, so the web draws the headline and the text in the app's own faces with no
  Bloom install in `node_modules`.
