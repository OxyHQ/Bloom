---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: an `ActionBar` in a `ButtonGroup` is a segment of the island, its content's width with no bleed, as the DOM's
  `.bl-button-group > .bl-actionbar`. Bled in a row that scrolls, the island was 12 narrower than its action (Watch's like, a pill
  narrower than tall).
