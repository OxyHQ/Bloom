---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM draws `DatePicker($day)` and `TimeField($time)`, as Bloom's web pickers do: the neutral outline trigger opens one month in the anchored panel (the chosen day on the primary's subtle pill, the chevrons, the weekday row) with the pending day's editable `DD/MM/YYYY` chip and Cancel / Apply, the day set on Apply; the time field is the chip's 104 × 38 field with its own draft, a forgiving reading (`9`, `930`, `9pm`), the arrows by `.step` and `.bounds`, the value always `"HH:mm"` and `.hourFormat("12h")` drawing `2:30 PM`. `.bounds`, `.unavailable`, `.weekStart`, `.locale`, `.placeholder`, `.presented` and `.labels` are the picker's own. A web build that used them was refused (B0960).
- Android draws `TimeField($time)` (it was refused by the Compose backend): the same chip-shaped field beside `DatePicker`, its draft committed on leaving it or on Done, the hardware arrows by `.step`, `.bounds` as `min` / `max`, `.hourFormat("12h")` and `.size(.sm)`.
