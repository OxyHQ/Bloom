---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `m$toastHost(node)`, what `.toastHost()` is on the DOM: the view hosts the toasts while its screen is in front (`screenActive`) and
  can be reached (not `inert` behind a modal). The one region moves into the host that came in front last: a box of no height at the start
  of its bottom toolbar (`.bl-toast-slot`, the stack hanging up from it and taking no room, 16px above the bar's controls), else sticky at
  its foot; back to the end of the body (the app's root, unchanged) when no host is in front.
