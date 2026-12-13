---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.imageSeed(url)`: a view's colour is the one Bloom's engine finds in a picture (an avatar, a banner, a post's media), its best seed, from
  which the whole theme is made as from any seed colour; the same API on the web, Android and iOS, held to the same goldens. The page keeps
  a picture's seed by its address, so the next load draws it on its first frame. `@oxy.so/bloom-language/paint-engine` exports
  `seedsFromImagePixels`, `seedsFromRgbBytes` and `seedHexFromImagePixels`, so a server can seed a colour from an uploaded picture.
