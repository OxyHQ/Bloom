---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'CheckoutSheet(header:methodSummary:) and selectedCheckoutMethod(_:in:)'
---

- BloomUI's `CheckoutSheet` accepts a custom order summary in `header`. Omitting it keeps the
  merchant heading. A summary that already contains the whole quote can pass empty lists
  for both items and totals to omit the order group. Use `methodSummary` to show the
  selected method. If it becomes unavailable, the picker offers the remaining choices.
  Radio rows expose their checked state. Use `selectedCheckoutMethod(_:in:)` to verify
  the selection again when the customer confirms.
