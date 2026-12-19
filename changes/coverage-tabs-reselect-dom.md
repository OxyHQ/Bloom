---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
existing: changed
approved: 'the coordinator, 2026-12-19: Tabs.pressOpenTab(.reselect) on the web scrolls the screen to its top, as documented'
---

- `Tabs(…).pressOpenTab(.reselect)` on the DOM: the open tab pressed again takes the screen the strip is in back to its very top (the
  navigator's `scrollToTop`) and no longer gives the app its value again; `.report`, the default, still does. Before, the DOM ignored
  the modifier. Mention's screens that write it: Activity (`components/Activity/ActivityScreen.bloom`), Saved
  (`components/Home/SavedScreen.bloom`), Explore (`components/Search/ExploreScreen.bloom`), Topic
  (`components/Search/TopicScreen.bloom`) and Watch (`components/Watch/WatchScreen.bloom`).
