---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- Keep sleep timers and up-next choices through presentation changes with `VideoControls.renderSurface`. Use `VideoFullscreen` for a native dialog that can follow wide videos into landscape and restore the previous orientation.
- Fill the entire viewport in fullscreen dialogs during rotation. Keep the previous landscape sidebar out of the first portrait frame and center the replay action when playback ends.
