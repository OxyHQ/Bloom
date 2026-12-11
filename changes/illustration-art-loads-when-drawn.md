---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- `bloom gen illustrations` writes each SVG's art in a file of its own, `<Name>IllustrationArt.bloom`, which the public view
  `<Name>Illustration` imports lazily and draws in a `Deferred`, Bloom's skeleton in the art's square until it is there: a web build loads
  an art the first time a view draws it, never with the page that names it (Mention's first load carried 380 KB of art before). Kotlin and
  Swift draw the art at once. Regenerate an app's illustrations to take it.
