---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Kotlin, a text's `.textAlign` inside a `.when` (Mention's AccountCategoryLine) is its own
  option, chosen by the condition (none, its natural alignment, otherwise; or the chain's own
  `.textAlign`). A margin or padding's edge written as text in a `.when` (`v.margin("top", "xs")`)
  is the runtime's `Edge`, and a written `.textAlign("start")` token is the runtime's
  `TextAlignment`, not Compose's `TextAlign`.
