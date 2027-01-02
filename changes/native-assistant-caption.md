---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Fade moving assistant suggestions at both edges on Android and on iOS builds with native masking. Keep short labels fully visible.
- Remove the vertical seams where the assistant button’s glow meets its rounded ends on native screens.
- Keep content visible when an app can load the JavaScript mask package but its installed binary lacks the native view.
