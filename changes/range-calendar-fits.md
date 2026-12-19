---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: "Homiio's lead (a940e211bfeb0ae77), 2026-12-19: RangeCalendar ran about 12 past a phone's search sheet; fix it at the root"
---

- BloomUI Calendars: `RangeCalendar`'s and `DayCalendar`'s panel is 328 wide only where it has the room. In a narrower place (a
  phone's sheet, a card's padding round it) it is that place's width: the twelve halves of the gaps between a week's days share what
  its seven 32 days leave, so the gaps give way alike and the days stay 32 (288 wide at a 320 window, 5.3 apart). Before, the panel kept
  328 and ran past its place's edge. At 328 nothing moves: the days are 12 apart and the week's ends at the grid's edges.
  The calendar stays as wide as its panels: it never stretches across its column, so its parent still places it (centred, leading).
