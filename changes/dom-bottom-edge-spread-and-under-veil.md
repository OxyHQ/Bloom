---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The bottom edge (a banner, a composer, a tab bar) fades what runs under it over 72 on the smoothstep the top edge uses, flat at both ends, instead of 48 on a ramp that spent its last fifth going from 0.2 to 0 and read as a gradient that ended too late. In the document layout the top and bottom toolbars are now under the card's veil, which cuts the card's rounded corners at the window's edge, so an opaque banner no longer shows its square corners over them.
