---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.corner(.concentric)` on the DOM: the corners of the shape the view sits in, less the padding and borders between them (Apple's concentric geometry, the kit's `resolveConcentricCorners`, held to it by a test). The geometry is the views' declared `.corner`, `.padding` and `.border`, recorded as they are set; nothing is measured. Before, the token wrote an invalid `border-radius` and the view had square corners.
