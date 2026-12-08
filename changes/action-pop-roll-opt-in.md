---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- An engagement `Action` pops its glyph and rolls its count only where it asks, as Bloom's `EngagementAction` did: `.popOnActivate()` pops the glyph (now with its ring bursting outward, on the DOM too) when a press turns the action on, and `.rollCount()` rolls the count from the value the press found to the one it brought (a rising count from below, a falling one from above, 400 ms on `outExpo`). Every action used to pop on any press that turned it on, and Android and iOS rolled every change of a count, a refetch's included; now neither plays for a change no press made. Web, Android and iOS.
