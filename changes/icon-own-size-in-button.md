---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An icon that names its size inside an icon-only button (`Button(Icon(.phone).size(.xl)).size(.xl)`) keeps it on Kotlin: the button's glyph size overrode it, so the glyph drew at the rung's (small next to the DOM, which already let an icon's own size win). The glyph of an icon-only button follows one table on both backends, 14, 16, 20, 20 and 24 at `xl` (the DOM drew 20 at every rung).
