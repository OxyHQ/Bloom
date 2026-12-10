---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android a menu's corner sits on its trigger's matching corner even when the trigger is closer to the window's edge than the
  16 dp margin (a toolbar button 12 dp from the edge): `glassMenuLeft` allows the trigger's own edge, so the morph grows out of the
  button and closes back into it, as on the web. Its numbers run on the JVM (`scripts/glass-menu-placement-conformance.sh`).
