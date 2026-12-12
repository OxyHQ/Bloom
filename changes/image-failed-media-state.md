---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A picture that does not load (`Image`, the media viewer's page; a 404, a refused fetch, bytes that do not decode) shows Bloom's failed-media state instead of a blank box, on the web and Android: the placeholder fill (`mutedFill`) with the picture glyph at its centre in the muted ink, 40% of the box up to 32. The browser's broken-picture mark and alt text are not shown; a load that succeeds (another address) takes it away. An Oxy size that fails is still asked again as the original first, an avatar keeps its own disc and a video still says it is unavailable.
