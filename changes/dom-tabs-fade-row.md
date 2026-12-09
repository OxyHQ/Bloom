---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A tab strip is the strip (its fill and its baseline, the whole width) and the row of tabs in it, which scrolls and fades at its ends. The fade was the strip's mask, so a pinned strip's own fill faded at its ends and the content scrolling under it showed through; now only the row is masked. The tabs are where they were.
