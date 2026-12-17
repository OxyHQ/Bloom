---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '.timeZone(_:)'
---

- `DateFormat.timeZone(_:)` (Swift's `.timeZone(.specificName(.short))`): a date's time-zone name among its fields, in the zone
  `formatted`'s `timeZone:` names (else the device's), so a time written in another place's zone says which one it is
  (`.dateTime.hour().minute(.twoDigits).timeZone()` in New York is "1:30 PM EST"). `TimeZoneStyle` is the name at the date
  (`.specificName(.short)` "EST", `.long` "Eastern Standard Time"), the name for the whole year (`.genericName`, "ET") or the
  offset from GMT (`.localizedGMT`, "GMT-5"), as Intl's `timeZoneName` writes it: on the web through Intl, on Android and iOS as
  ICU's skeleton letters (`z`, `zzzz`, `v`, `vvvv`, `O`, `OOOO`).
