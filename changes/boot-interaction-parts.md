---
package: '@oxy.so/bloom'
bump: patch
section: Performance
---
- What a screen shows only after an interaction is no longer in an app's first load: `Toaster`
  (and `ToastOutlet`) load their rows, positioners and host with the first toast, and
  `DatePicker` and the settings date field load the calendar and the day chip when they first
  open (the popup opens once it has loaded, never empty). On the web each is its own chunk:
  Mention's web boot drops by 17.3 KB gz (2,052,610 to 2,035,279). APIs are unchanged.
