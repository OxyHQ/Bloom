---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- `Tabs`' underline indicator is Material 3's: 3 high on the strip's baseline with its top corners rounded and its foot flat, half the width of the chosen tab's label (the tab less its padding), centred under it. It glides to the tab chosen next on the emphasised curve (250ms, a millisecond more for every 10px it travels, 400ms at most), its leading edge a little ahead of its trailing one, and takes that tab's width there; a choice made mid-glide retargets it from where it is drawn. On the web it is one box over the row's foot, in the scroller's one cell with the row of tabs (so it scrolls with them and takes no room), moved by a transform only (keyframes of `translateX` and `scaleX`); the strip measures its tab itself (a `ResizeObserver` puts it back under the tab when the tab or the row changes size). On Android the two edges are two `Animatable`s. Under reduced motion (the system's animations off on Android) it moves at once.
