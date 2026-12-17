---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- BloomUI's `Calendars` (`import Calendars`), ported from the kit's calendar in `.bloom` on Bloom's bases, so the web, Android and
  iOS draw one source: `CalendarView` (a calendar page's header over its month of events, 1300 wide at most), `CalendarViewHeader`
  (a `TopToolbar` in the page: the month as its title, the host's actions, "New event", the month switcher), `CalendarViewMonthSwitcher`
  (the month's chevrons around its title, which opens the month's days in a popover from `sm`) and `CalendarViewMonthGrid` (seven
  weekdays over six weeks of day cards: a hairline lattice below `sm`, cards 8 apart and 94 to 164 tall from it; each day's events as
  subtle Buttons in their tint, the last four under "+N more" past three; a day pulsed for 3 s). `CalendarViewEvent` is an event, and
  `calendarMonthGrid`, `calendarAddMonths` and the other `calendar…` functions the date maths they share.
