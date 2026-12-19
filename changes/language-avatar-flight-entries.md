---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
existing: changed
opt-in: 'AvatarFlight (the standard library''s AvatarFlights, AvatarAnchor and AvatarFlightLayer replace the removed nodes)'
---

- The language's `AvatarAnchor` and `AvatarFlightLayer` nodes, which no platform drew (B0960), are gone from the spec. The names are
  now the standard library's `AvatarFlight` views, which take an `AvatarFlights` (`AvatarAnchor(flights:key:) { … }`).
