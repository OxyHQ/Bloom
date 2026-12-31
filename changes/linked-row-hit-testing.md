---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- On the web a row with `.link(href)` inside a stack over a background receives
  presses across the entire row, including its label, padding and spacers.
  The keyboard can focus a full-width linked row in a column and activate it with Enter.
