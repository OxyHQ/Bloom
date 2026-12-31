---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- `TextEditor` honours its explicit type ramp. A view using `.id` keeps its editor and selection during unrelated model notifications and redraws when its key changes.
