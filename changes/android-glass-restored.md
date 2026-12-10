---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- Android's glass is again the one it was before 2026-12-10's rewrite (the owner's call, ADR 0014): `Modifier.bloomGlass` and the Lens
  with its own shader, recipe and numbers, the emitter's glass calls mapping to it as before. Kyant's verbatim AGSL, `Modifier.glass`,
  `GlassScroll` and the dispersion, rim and outer shadow that came with them go. The web's glass is unchanged.
