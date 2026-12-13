---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android a `replace` with another tab of the screen in front (`@tab`) shows it there, the screen staying, with no step of the history:
  Back leaves the screen instead of walking back through the tabs chosen on it, as on the web. It drew a new screen in place of the one
  in front.
