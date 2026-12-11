---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `BarListCard` (BloomUI's `ChartCards` module, `import ChartCards`): the dashboard's breakdown list, ported from the kit's code. One
  bar per row behind its label and value (a `Meter` at the theme's second chart colour, 14%, 26% of its emphasis under the pointer), one
  list (`items`, `title`) or several under underline `Tabs` (`BarListTab`), each value its share of the list's total or the value itself
  (`metric: .value`, with `format` and `showShares`), the rows past `limit` faded under a "more" button. One `.bloom` source draws it on
  the web and Android; its numbers and ratios are plain functions with their tests.
