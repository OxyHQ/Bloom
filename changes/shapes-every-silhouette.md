---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- Every one of Bloom's silhouettes is drawn on every platform, from one table (`runtime/web/src/shapes.ts`, the kit's paths and its squircle, copied to Android and SwiftUI by the shape bake): `Avatar(…).shape(…)` and `AvatarGroup(…).shape(…)` cut the picture, the initials and the fill to any `ShapeName` (`.heart`, `.verySunny`, `"4-sided-cookie"`…; a group's ring follows the outline, inside it), and `Shape(name)` draws one as a picture, `.fill`, `.stroke(color, width)` inside its outline and `.image(source, alt)` cut to it (BloomUI's `BloomShape` on SwiftUI). Android drew only the circle and the squircle, and the DOM approximated them with a rounded corner.
