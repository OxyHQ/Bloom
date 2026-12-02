---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- On Kotlin, the floating header docks as Bloom's `HeaderDockProvider` does. Over the last 12 before the screen's first sticky row reaches the header, the header's band turns opaque (the surface's fill, over the status bar too), whatever `titleReveal` says. `.titleReveal(.onDock)` also fades the title in, so a profile's name shows once its tab strip docks. `.onScroll` fades the title in over the first 20 of scroll.
- On Kotlin, a pushed screen's header sits 6 lower and its band ends 68 below the status bar, as React Native's stack header does on the 8a; a sticky row docks at that edge. A start-aligned title follows the back button by 12, as Bloom's `PageHeader` does.
- On Kotlin, `.scrollEdge(…)` on a screen or its header draws Bloom's scroll-edge scrim behind the floating header: the surface's colour solid over the status bar, then fading across the header's row. `.auto` fades it in over the first 20 of scroll, `.always` keeps it and `.none` draws none. A docking header's scrim gives way to its fill. A screen without the modifier is drawn as before.
