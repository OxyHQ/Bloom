---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `--renderer dom` draws `.when(condition) { v in … }` (B0960 before): the closure's chain is the variant
  recorder's methods (`v.frame({ width: "640" })`), not modifiers of a node. A scheme or a state (`.dark`,
  `.hovered`, `.focused`, `.pressed`) is B0960 naming it.
