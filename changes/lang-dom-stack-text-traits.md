---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The DOM renderer hands a stack's `.font` and `.leading` to the texts inside it, as the React
  path's environment does; a text's own still wins. `m$font` and `m$leading` set
  `--bl-text-size` and `--bl-text-leading`, which `.bl-text` reads. A text under a stack's
  `.font(.lg)` was 13px, against 17px on React. `bench/noreact`'s Texts screen has the three
  cases: 16 parity differences before, 0 after, light and dark.
