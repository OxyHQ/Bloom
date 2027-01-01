---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `Keyed(identity:)` gives part of a view a new lifetime when its key changes. Editors and readers can discard the previous item's state without resetting navigation. `PerAccount` uses the same boundary.
