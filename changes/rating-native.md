---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `Rating(…)` is drawn on Android and iOS, as the DOM draws it: a star (or five, `.style(.stars)`, each filled to its share from the
  line's start), the value in semibold and the count (`(128)`, or `· 128 reviews` with `.countStyle(.reviews)`), 4 apart; `sm` a 14
  star over body 2, `md` a 16 star over body; `.tint`, `.starTint`, `.countTint`, `.emptyTint`, `.starSize`, `.fillValue`,
  `.showsValue`; one name for a screen reader ("Rated 4.9 out of 5, 128 reviews"). Before, `bloom check --platform android` stopped at
  "the `Rating` node is not supported by this backend yet".
