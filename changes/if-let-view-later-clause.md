---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Web: `if let a = x, let b = y` where a later clause binds a `View?` (read once into a temp) declares that temp beside the
  condition chain, where the arm reads it. It was declared inside the function the clause was evaluated in, so the arm's
  temp was out of scope: Allo's `alloChannelsToolbar` (`if let lead = leading, let end = trailing`) threw `$t1 is not defined`
  on mention.org (the Chat pages' toolbars).
