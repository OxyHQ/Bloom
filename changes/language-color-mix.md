---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `colorMix(a, b, by)` in the DOM runtime (`@oxy.so/bloom-language/dom`), what `Color(mix:with:by:)` compiles to: a CSS
  `color-mix(in srgb, …)` of two colours, a role kept as its theme variable so the mix follows the scheme; the fraction is
  clamped to 0 to 1.
