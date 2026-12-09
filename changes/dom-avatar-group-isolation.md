---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- An avatar group isolates its faces' stacking order (`isolation: isolate`): the overlapping faces no longer rise over a sticky bar the group scrolls under, so a sticky view needs no z-index of its own.
