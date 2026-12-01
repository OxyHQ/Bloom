---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A `Routable` case's `@path("…")` on Kotlin. Its `routeSegments` fill the template, with a
  value's literal prefix and suffix around it (`@path("@{username}/{tab}")` is `/@nate/likes`), and
  an Optional last value that is `none` leaves its segment off.
- The route table matches each case's template (and, with an Optional last value, the template
  without it). It strips a value's prefix and suffix, reads its text as the value's type, and the
  match with the most literal text wins, the first declared on a tie (`routing.ts`'s
  `literalWeight`).
- A `String` enum's value is its raw value in a path, and only a raw value matches it. It ranks
  above a free value and below literal text. A plain `Routable` enum's table is its cases'
  templates too.
