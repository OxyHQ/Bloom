---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Date.formatted(.relativeTime(presentation:unitsStyle:allowedFields:))` (Swift's `allowedFields:`): the app chooses the units a relative
  date is written in, and it is written in the largest of them the distance reaches, in the whole units that have passed, never rounded
  up, as `Intl.RelativeTimeFormat` writes the count a page gives it (`format(-Math.floor(ms / 60000), "minute")`). Fifty minutes ago is
  "50 minutes ago" with `[.minute, .hour, .day]` (Bloom's own steps, without it, say "1 hour ago"); within the smallest unit it is none of
  it ("this minute"). The same text on the web (Intl), Android (ICU, the same Bloom code) and SwiftUI (`Time.swift`).
