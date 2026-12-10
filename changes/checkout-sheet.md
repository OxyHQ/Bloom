---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomUI `CheckoutSheet`: a checkout's content, generic over who sells and how they are paid: the order's lines and totals
  (already formatted by the host), the ways to pay (`CheckoutMethod`, a disabled one visible with why), the chosen way's own
  content (a provider's fields in a `WebContent`, a wallet's hand-off) and the pay button, with the selection, the amounts
  and the authorization the host's. It never holds a card number, computes a price or decides an outcome.
