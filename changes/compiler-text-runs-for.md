---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `for` among a `Text`'s or a `RawText`'s runs draws them: `RawText { for part in parts { if …
  { Text("Terms").link(url) } else { Text(part) } } }` was one run holding an array, which
  checked clean and drew nothing. The loop's runs are now the text's own, spread in order
  (`...parts.flatMap(…)` when an iteration draws several), wherever the loop stands.
