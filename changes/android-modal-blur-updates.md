---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Android modal backdrops now update when content animates in the window beneath them. The existing blur renderer consumes source draw notifications only while the modal is attached.
