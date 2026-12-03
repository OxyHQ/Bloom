---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A list row's own tokens by their Swift names: `.density(.compact)` on `ListItem`, `MailRow` and
  every node with densities of its own (it was B0502), and `.supportingLines(.adaptive)` (it was
  B0212). `.supportingLines` still takes a count written out (`.supportingLines(2)`): the spec's
  new `numbers` lists the parameters that take a whole number besides their tokens.
