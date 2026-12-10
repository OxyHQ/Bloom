---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A code block's copy, a composer tile's remove, a collapsed breadcrumb's `…` and the date picker's month arrows are Bloom's Button (icon-only,
  compact; the remove a glass circle over the tile), their own CSS gone (ADR 0015). A test fails when a raw `<button>` is made anywhere but
  `buttonNode`, unless it is a control of another concept named in its list (a switch, a select's field, a calendar's day…), a list that only
  shrinks.
