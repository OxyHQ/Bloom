---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.haptics(enabled)`: an environment value that says whether what is inside may vibrate
  (`false`: no haptic plays there, whatever the person's own setting; a view inside may say
  otherwise). React draws Bloom's `BloomHapticsProvider` around the view; the web, which has no
  haptic, ignores it.
