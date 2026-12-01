---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- `DatePicker` and `DateRangePicker`: a date can be typed on a phone again. The chip's number pad
  has no `/`, so a typed date always reverted. The chip now inserts the separators as each field
  fills, also reads eight bare digits (`15112026`), and writes and reads its fields in the
  locale's order (`MM/DD/YYYY` in en-US, `YYYY/MM/DD` in ja; `DD/MM/YYYY` stays the default).
