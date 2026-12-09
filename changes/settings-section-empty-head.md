---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The DOM renderer draws no head for a `SettingsSection` with no title nor description: its `display: flex` outranked `hidden`, so an untitled section kept 8 of gap above its rows (every untitled section of an app's settings page sat 8 lower than the kit's).
