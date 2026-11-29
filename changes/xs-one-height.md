---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- `xs` is one height for every line control, 24, as `sm`, `md` and `lg` already were (32, 36, 44): a `TextField` (and an `InputGroup`) at `xs` is 24, was 28, and a `SegmentedControl`'s `xs` track is 24 (16 segments on its 4px padding), was 28. A `Button` at `xs` was already 24, so a row of mixed `xs` controls did not line up.
