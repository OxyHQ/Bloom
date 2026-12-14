---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
existing: changed
approved: 'the owner, 2026-12-14: hover only where the original had it'
---

- Android and SwiftUI: a view with only `.onPress` draws no state layer (`bloomOnPress(states = false)`, `BloomPressTarget`'s
  `states` false by default); `.interactionStates(true)` asks for it (a custom row, `SidebarItem`), a `ListItem` draws its own.
  As on the web ([interaction states](../docs/interaction-states.mdx)), the layer is a role's, not every press's.
