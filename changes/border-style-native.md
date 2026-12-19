---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: '`.border(…).borderStyle(.dashed)` and `.dotted` draw their line on iOS (it was solid there); Android and the web are unchanged'
approved: 'Gemies lead, 2026-12-19: the connectors store tile (`ListItem.border(.border, .thin).borderStyle(.dashed).corner(.lg)`) must be dashed on Android and iOS'
---

- `.borderStyle(.dashed)` and `.borderStyle(.dotted)` on iOS: the view's own `.border` is dashed (three widths and three) or dotted
  (one and one), round with its corner, as Android and the web draw it (React Native's `borderStyle`). Only the view's own border
  takes it, never a border of the views inside it. The modifier-coverage probe writes it after a `.border`, its only meaning, and
  measures it drawn on all three platforms.
