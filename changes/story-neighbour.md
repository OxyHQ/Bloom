---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- A story viewer can turn past a page whose items are still loading. `storyItemAt` returns `none` for an empty or out-of-range position.
