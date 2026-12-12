---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android draws `Text(…).contentTransition(.numeric, value)` and `.contentTransition(.roll)` (the Compose backend reported them
  unsupported): each character that changed rolls out and its successor in, aligned from the end as a number's places are (or the
  whole text with `.roll`), up when `value` rose and down when it fell, over `roll`; the first text and every text with the
  system's animations off are set at once, and TalkBack reads the whole text once (`RollingText`).
