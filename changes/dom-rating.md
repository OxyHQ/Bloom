---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The web draws `Rating` (it was B0960): a star, the value and the count under one accessible name (`Rated 4.9 out of 5, 128 reviews`), `sm` (a 14 star over 13/18) or `md` (16 over 14/20); `.style(.stars)` fills five stars to the value (`.fillValue`, or the value read as a number, a localised `"4,5"` included), each star one box masked to its outline and painted to its share, from the line's start in either direction. `.count`, `.countStyle(.reviews)`, `.showsValue(false)`, `.starSize`, `.tint`, `.starTint`, `.countTint` and `.emptyTint` as the kit's. Android and iOS do not draw it yet. Mention's feed marketplace draws its feeds' stars with it.
