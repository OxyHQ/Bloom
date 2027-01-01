---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- A sticky section that collapses to zero releases the header's opaque background. Expanding it restores the shared dock without remounting the controls.
- Set `bottomBarPlacement="overlay"` on an app shell panel to let a scroll view continue behind a fading footer on native. The scroll view still reserves the measured height at the end.
