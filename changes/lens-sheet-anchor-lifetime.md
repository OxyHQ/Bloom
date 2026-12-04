---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Android Lens buttons follow the visible bounds of their sheet. Closing or clipping the sheet also closes its open menu and submenu, including a menu displayed above the keyboard.
- Grouped Lens controls inside sheets keep their individual shapes and touch targets. TalkBack exposes the active submenu and activates its rows.
