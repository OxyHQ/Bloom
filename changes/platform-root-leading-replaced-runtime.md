---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '.replacesRootToolbarLeading'
---

- The DOM's top toolbar follows its root leading (`environmentValues.rootToolbarLeading`) instead of reading it once: a value that changes
  builds the control again in the same slot, first in the row, so a state's own control can take the shell's place and give it back. A
  value that never changes draws as before; a sheet's or a dialog's toolbar still draws none.
