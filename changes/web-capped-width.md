---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
---

- On the web, a view with `.frame(width: .full, maxWidth: …)` now follows its column's alignment when the maximum leaves free space. This keeps centered grids and the content above a list aligned on wide screens.
