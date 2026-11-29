---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A `.glass()` or `.buttonStyle('glass')` button is sized by its input, matching Bloom's floating chrome: 44 (`lg`) under a finger (native, or the web with a coarse pointer) and 36 (`md`) under a fine pointer. It was always 44, even with a mouse. It follows a change of input device, through the runtime's `useTouchInput`, which mirrors Bloom's.
