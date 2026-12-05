---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Android glass keeps its captured background when a clipped view animates elsewhere on screen. Window captures and GPU synchronization resources are released when their owners finish using them.
