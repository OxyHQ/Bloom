---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Segmented($value, Option(a, "A"), Option(b, "B"))` draws on the DOM and Android: the kit's `SegmentedControl`. A full-pill track (`backgroundSecondary`, 4 of padding, 2 between) with the chosen segment on the card's colour (sliding under it over 200 ms on the DOM), a chosen label medium in the text's colour and the others regular in the secondary text; `GEOMETRY`'s rungs (`.size`: 16/6, 24/8, 28/10 by default, 36/12), `.style(.plain)` with no track or thumb, `.tabs()` announcing tabs, `.disabled`. A radio group whose arrow keys move the choice.
