---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- Android's glass draws Kyant's AGSL as he wrote it (AndroidLiquidGlass, Apache-2.0, ADR 0014): `GlassShaders.kt` carries his
  `RoundedRectSDF`, `circleMap` and the bodies of his refraction, refraction-with-dispersion and default-highlight shaders line for line,
  under his licence header, in place of Bloom's rewrite of them. Changed only for Bloom's renderer: they are functions of one program,
  `content.eval` reads inside the node, and a menu's morph or a group reads Bloom's field for the distance and the normal. His uniforms are
  set as his `lens` and highlight set them (per-corner radii, the amount negated, 45°, falloff 1). The rim is half as bright as before: his
  paint's alpha 0.5 scales his shader's white, which the old port missed; his stroke and its mask blur are drawn in the shader. Every
  refracting glass disperses at rest with his seven reads, `(x · y) / (hx · hy)`, signed as his.
