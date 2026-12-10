---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A sidebar row can say that something is new there: `SidebarNavItem(badge:)` takes a `TabBadge` (a dot, or a number, `99+` past 99, in its tone), drawn on the row's glyph's top end in every form of the panel and said after the row's name ("Activity, 3 new"), on the accent's colour while the row is in front. It is the bottom bar's own mark, one implementation: the new universal modifier `.glyphBadge(_ badge: TabBadge?, _ selected: Bool = false)` puts it on any glyph, the web through `destinationMark` (`bottom-bar.ts`, the tab's mark and the glyph's, one look in `.bl-destination-badge`, seated as a layer of the glyph's own cell so a badge coming moves nothing) and Android through `Modifier.destinationMark` (`Chrome.kt`, which the tab's glyph box draws too).
