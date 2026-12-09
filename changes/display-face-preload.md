---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A web page preloads its title face with its text face: each cut of the display family (`--bl-font-display`), so a large title or a toolbar's title is never drawn in the display face's serif fallback first and then swapped.
