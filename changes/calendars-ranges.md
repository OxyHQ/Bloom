---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- BloomUI's `Calendars` picks dates too, ported from the kit's date pickers: `RangeCalendar(selection: $range)` (month panels, 328
  wide with 32 days 12 apart; a span chosen by two presses in either order, its band following the pointer between them and joined
  across the days of a week; `minDate`, `maxDate`, `isUnavailable`, `weekStart`, `months: 2`), `DayCalendar(selection: $day)` (one
  day), and `DateRangePicker(selection: $range)` (an outline Button that opens the calendar in a popover with the quick-select presets
  and two months from `lg`, the pending range's chips and day count, Cancel and Apply). `DateRange`, `calendarRange`,
  `calendarRangeDays`, `dateRangePreset` and the others are their rules.
