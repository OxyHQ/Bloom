---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- In the document layout a bottom toolbar's edge layer now carries the surface, so what runs under an opaque bar (the sign-in banner) fades into the bar instead of ending in a blurred band against its hard top edge. A bounded host (a Deck's panel, the compact pane) already did it with a mask on the content's view.
