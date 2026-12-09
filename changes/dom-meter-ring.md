---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM draws `MeterRing(value, max)` / `ProgressRing`: the share as an arc of a ring, `.size` across and `.thickness` its stroke, the accent's arc from the top over the neutral ring (`.tint`, `.trackTint`, `.backdrop`, `.cap`), a progressbar read as a share (`.valueText`, `.decorative()`), as Bloom's `MeterRing` draws it. A web build that used it was refused (B0960).
