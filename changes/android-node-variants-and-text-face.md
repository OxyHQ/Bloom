---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android: a node's own modifier in a `.when(…)` variant (`v.font("48")`, a stack's `v.spacing(.none)`) is the node's argument
  while its condition holds, the last variant that holds deciding. A text's `.font(…)`s are one style: its size or role and
  its face (`.font(.display)`, `.mono`), as the DOM's font size and family are two properties, where two `font =` arguments
  did not compile. A size the spec names by its number (`.font("48")`, `.leading("48px")`) is that size (`fontOfSize`,
  `leadingOf`), so no table has to list it.
