---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a list's sticky row (a profile's tab strip) is drawn above the rows that scroll under it: moved down in its layer to pin below the floating toolbar, it was covered by the rows laid out after it (a pinned post's "Pinned" line over the strip).
