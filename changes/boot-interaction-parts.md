---
package: '@oxy.so/bloom'
bump: patch
section: Performance
---
- On the web, what a screen shows only after an interaction is no longer in an app's first load,
  and each part is its own chunk. `Toaster` (and `ToastOutlet`) fetch their rows, positioners and
  host once the app is idle after its first render, and at the latest with the first toast. If
  that fetch fails (offline, a failing CDN), it is reported and retried, and the app keeps running.
  `DatePicker` and the settings date field fetch the calendar and the day chip when the pointer is
  over the trigger, it is pressed or it is focused. The popup opens once they have loaded, never
  empty. Native links both statically, as before. Mention's web boot drops by 17.3 KB gz
  (2,052,610 to 2,035,279). APIs are unchanged.
