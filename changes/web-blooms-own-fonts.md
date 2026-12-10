---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- An app that packs Bloom's own font files (`App(fonts:)`, for Android: Gemies' `InterVariable.ttf` and the display face) is served Bloom's web files of them: the display face's WOFF2 as it is (77 KB, not 87 KB encoded again), and Inter as its Latin subset (48 KB), preloaded, before the app's whole face (366 KB), which the browser loads only for a letter outside the Latin.
