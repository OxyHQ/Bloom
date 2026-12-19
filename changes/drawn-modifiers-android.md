---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
existing: changed
approved: 'coordinator, 2026-12-19: drawing documented modifiers that were silently ignored, so apps match what they declared'
---

- Android draws modifiers it took and did nothing with (`scripts/check-modifier-coverage.mjs`), each as its docs say and the web draws it:
  `Avatar(…).tint(.blue)` the initials disc's tint over the one its name derives (`AvatarColor`); `TextEditor(…).keyboard(.emailAddress)`
  the keyboard it asks for; `VStack { … }.wrap()` children flowing onto further lines (Compose's FlowColumn, FlowRow along
  `.axis(.horizontal)`, each line with the stack's `justify`); `Dialog(…).detached()` a bottom dialog floating above the safe area, every
  corner round, the gutters beside it; `VirtualList(…).headerFitsContent()` the header's container stretched across the list at its
  content's height; `TopToolbar(…).id(key)` the bar's test tag, as a `BottomBar`'s `.id`. Who writes them today: `.headerFitsContent()`
  Mention (Activity/ActivityScreen.bloom, Jobs/JobDiscoveryScreen.bloom), Allo (allo-channel-screens/AlloChannelScreens.bloom) and Inbox
  (search-list/SearchListPanel.bloom, subscriptions/SubscriptionsScreen.bloom); the others no app writes (before, Compose refused them).
- `Dialog(…).presented($open)` was drawn on Android already: the coverage probe wrote it inside `.dialog($flag, …)`, which binds it twice;
  it is probed as an app writes it now.
