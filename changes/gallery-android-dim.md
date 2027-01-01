---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Isolate each `ScreenScope` from the presenting screen’s docked tabs. Scrolling a feed no longer turns the viewer header into a solid strip.
- Reserve the height of side controls in a centred floating `PageHeader` when its title changes or disappears.
- Use the floating `PageHeader` for adaptive gallery controls so they line up with the screen below. Keep the source visible under a dark translucent backdrop in the adaptive Android photo viewer. Reduced transparency and page mode still use an opaque background.
