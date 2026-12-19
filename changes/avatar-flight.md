---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`AvatarFlights`, `AvatarAnchor(flights:key:)`, `AvatarFlightLayer(flights:)`'
---

- `AvatarFlight` in the standard library: avatars that fly from one place on the screen to another instead of vanishing from one and
  appearing in the other (a chat's greeting avatar into its header, a group's avatars joining it), ported from the old kit's
  `useAvatarFlights`. `AvatarFlights` holds a screen's flights, `AvatarAnchor(flights:key:) { avatar }` is an avatar's box,
  `AvatarFlightLayer(flights:)` draws them over the screen, and `await flights.launch([AvatarFlightSpec(key:from:to:)])` starts them,
  on the old kit's arc and timings (800 ms; `avatarJoinFlights` shrinks into the target's centre and merges over 950 ms, 120 ms
  apart). Drawn on the web (a top-layer popover, Web Animations) and Android (graphics layers, a box over the screen); iOS draws the
  anchors and flies nothing yet. The spec's `AvatarAnchor` and `AvatarFlightLayer` nodes, which no renderer drew, are gone.
