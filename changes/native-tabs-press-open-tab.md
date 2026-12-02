---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `Tabs(…).pressOpenTab(.reselect)` compiles and does what React's does: pressing the open
  tab reselects the screen (`LocalScreenReselect`, a screen's scroll-to-top-and-reload, nothing when
  the screen provides none) instead of reporting the value again; `.report` stays the default.
