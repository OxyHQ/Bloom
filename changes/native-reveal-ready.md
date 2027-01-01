---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- `AppShell` can prepare a native reveal drawer during idle time with `drawerPreload`. Presses and edge swipes uncover the same destinations without waiting for the navigation rows to mount. While closed, the prepared navigation stays outside touch and accessibility and reports its screen as inactive.
