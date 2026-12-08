---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A screen that is not the root of its stack nor a tab's page has Back even with nothing under it (a page opened by its address, a screen that replaced the foot with `replace(…)`), and Back puts the root in its place, as the original's did. On the web `dismiss()` and `canDismiss()` follow the drawn Back; on Android `replace(…)` at the foot of a tabbed stack, which did nothing, now opens the screen over the root, and a restored history whose first screen is away from the root does the same.
