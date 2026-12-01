---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `EmptyState` and its modifiers `m$illustration`, `m$action`,
  `m$secondaryAction` and `m$caption`: one group named by its title and description (or its
  `.label`), its slots in Bloom's order whatever the chain's, its text in the ink of the surface
  it is on (`--bl-es-text`, `--bl-es-text2`, generated per surface depth from Bloom's
  `surfaceTextOn`), its title in the display face, its actions drawn as Bloom's, and a compact
  rung. Its stylesheet is kept only on a page that draws one.
