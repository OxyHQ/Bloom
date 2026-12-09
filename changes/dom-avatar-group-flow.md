---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- An avatar group lays its faces out in the flow: a stack is a grid whose columns are the step between faces (no negative margins), a row a flex row with a gap, a conversation one grid cell in which each face's slot is padded to its place (no absolute positions). `.underlay` is a sticky layer in the page's grid cell, as tall as the window, with no negative margins.
