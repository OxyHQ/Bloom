---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- `Segmented(…).tabs()` builds for Android: the control is announced to TalkBack as a group of tabs and each option as a tab (as the
  DOM's `tablist` and `tab`), not as a choice of radios; it draws as before. The Kotlin backend refused the modifier ("the runtime's
  `Segmented` takes no `tabs`"), so an app that used it did not build for Android.
