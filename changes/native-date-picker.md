---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin/Compose: `DatePicker($day)` is drawn as Bloom's React Native `DatePicker` draws it on a
  phone — the 38-tall trigger, the popover as Bloom's detached bottom sheet, one month panel (326
  wide, 32 px days 12 apart, the chosen day on the primary's subtle pill, days outside the bounds
  or unavailable in the tertiary text), the editable `DD/MM/YYYY` chip and Cancel / Apply, the
  day pending until Apply. `.bounds(min, max)` (either end `none`), `.unavailable { day in … }`
  (or a function), `.weekStart`, `.locale`, `.placeholder`, `.disabled`, `.presented($open)` and
  `.labels({ cancel, apply, previousMonth, nextMonth })` are its parameters; the month, weekday
  and trigger text are formatted by the device's ICU in the Gregorian calendar, and Bloom's own
  strings come in each Bloom language.
