---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- `CallControlLabels.returnToNamedCall` lets a host localize the entire action that expands a minimized call, including the position of `{name}`. Apps that omit it keep the original English joiner.
