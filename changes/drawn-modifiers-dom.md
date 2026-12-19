---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
existing: changed
approved: 'coordinator, 2026-12-19: drawing documented modifiers that were silently ignored, so apps match what they declared'
---

- The DOM draws modifiers it took and did nothing with (`scripts/check-modifier-coverage.mjs`): `ScrollView { … }.onEndReached(load,
  threshold)` asks once each time the end of its content comes within `threshold` viewports (2 by default) of what shows, once for each
  length (`list.ts`'s `watchScrollEnd`: an observer rooted at the view's scroller watches its content's last view against a band from
  the threshold below what shows; the list's mark only says the view is in the page and has no box, so a spaced view ends with no gap; no
  scroll or size is read); `Dialog(…).detached()` floats a dialog presented from the bottom
  above the safe area with the gutters beside it (`bl-sheet-detached`); `VirtualList(…).headerFitsContent()` keeps the header at its
  content's height across the list (`flex: none; align-self: stretch`). Who writes them today: `ScrollView.onEndReached` Gemies
  (skills/SkillsScreens.bloom) and Mention (Profile/ProfileMediaPicker.bloom); `.headerFitsContent()` Mention (Activity/ActivityScreen.bloom,
  Jobs/JobDiscoveryScreen.bloom), Allo (allo-channel-screens/AlloChannelScreens.bloom) and Inbox (search-list/SearchListPanel.bloom,
  subscriptions/SubscriptionsScreen.bloom); `Dialog.detached` no app.
