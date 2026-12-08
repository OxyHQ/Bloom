---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- Bloom has one spinner on every platform, the one Bloom's kit drew: a solid shape that morphs into the next of its loop of seven (a soft burst, a 9-sided cookie, a pentagon, a pill, a sunny star, a 4-sided cookie, an oval) every 650 ms on the emphasized curve, while the whole of it turns once every 5 s. Its frames come from the same rounded-polygon morph engine on every runtime (the DOM builds them as it draws, `shape-morph/`; Android and SwiftUI read them baked by `runtime/web/scripts/shapes/bake.ts`). `ProgressView()`/`Loading()` draw it at xs 16, sm 20, md 24, lg 44 in their tone (the accent by default, `.tint(…)`, or `.foreground(…)`), centred in 16 of room (`.style(.inline)` and `.style(.top)` as the kit had them); `SpinnerIcon()` is the glyph alone (26 by default); a busy `Button` keeps its content in place, unseen, under it at its size's glyph (14, 18, 20, 20, 24); a loading toast and Android's pull to refresh draw it too. The platform rings (the CSS border spinner, Compose's arc and React Native's indicator, SwiftUI's `ProgressView`) are gone. Web, Android and iOS.
