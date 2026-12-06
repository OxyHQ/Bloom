---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- The web top toolbar's edge effect (the blur and the content fade under a floating top toolbar) stays inside the toolbar's own box: it starts at the box's top and ends exactly at the row's foot, with no 48px tail below it. The ramp is the box's last `min(48px, box)` on a smoothstep that is flat at both ends, and the content's own fade uses the same curve inside the box (it no longer runs 48px past the row). The bottom edge is unchanged.
