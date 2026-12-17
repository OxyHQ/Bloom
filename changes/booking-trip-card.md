---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- BloomUI's `Booking` (`import Booking`), ported from the kit's booking family in `.bloom` on Bloom's bases, so the web, Android and
  iOS draw one source. `TripCard`: a stay booked, upcoming or past, as a Card (a 16 corner, 12 in) with its photo (176 by 132 beside
  the text from the `sm` window, the card's width at 3:2 over it below; `orientation` holds either) and its text (a subtle status
  Badge, the place, the host line, the dates), the host's actions under it; with `onPress` the whole card is one press named from
  the place, the dates and the status, its actions their own Buttons.
