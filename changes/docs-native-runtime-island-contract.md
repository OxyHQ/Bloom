---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Documented
---

- The island contract in `docs/native-runtime-api.mdx`, as the hosts implement it: keyed islands
  (`islandKey`; `BloomIslands.setProps`, `setTheme` and `prepare`; intents as
  `BloomIslandEvent` with the press anchor), a key per screen and its bounds (parked and
  prepared compositions), the theme an island draws in, a screen's header as
  `VirtualList.headerContent`, and the material in an island.
