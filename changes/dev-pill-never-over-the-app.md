---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- `bloom dev web` draws nothing of its own over the app but a small pill of counts: the pill no longer carries the latest message
  (a toast-wide bar that covered a menu's row and took its taps), it steps aside while the app shows a menu, a popover, a sheet or a
  dialog, and the `Updated 2 views` line is said to assistive technology instead of drawn in the corner. The messages are in the list
  the pill opens.
