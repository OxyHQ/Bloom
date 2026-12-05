---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- On Android a screen whose top toolbar is declared inside the view that holds its bottom toolbar (a thread in a composer's screen) lets its content pass behind the status bar and the display cutout; it was clipped at the inset.
