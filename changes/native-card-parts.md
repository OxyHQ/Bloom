---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: a card's parts draw as React Native's. `CardHeader` (16dp at the sides and top, 8dp
  below), `CardBody` (16dp at the sides, 8dp above and below) and `CardFooter` (a row at the end,
  8dp apart, 16dp at the sides and below, 8dp above) hold their views, given as arguments or in a
  builder. `CardTitle(text)` is 17/22 semibold in the text colour and `CardDescription(text)` is 14/20
  in the secondary text colour, and `.lines(n)` caps either.
