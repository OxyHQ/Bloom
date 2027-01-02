---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Preview closing the navigation drawer with Android’s predictive Back gesture and restore it on cancellation. The foreground window, keyboard and overlays above the drawer take precedence. Existing Android builds keep their regular Back controls.
