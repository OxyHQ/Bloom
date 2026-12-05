---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- The bare tab bar (`.tabBarStyle(.bare)`) takes ChatGPT's measured look on Android: the plate behind the tab in front is opaque and neutral (`#1f1f1f`, a light grey in the light scheme) 76.5 x 50 dp, the tabs 118.5 dp apart, the plate 24.6 dp above the bar's gap, the room the content keeps over it 11.6 dp (a composer clears the plate by 30 px at 420 dpi, as ChatGPT's does), the glyph 24 dp and, in front, filled and in the foreground colour (not the accent). The numbers are `ChromeMetrics.bare*` tokens.
