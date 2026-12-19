---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
existing: changed
approved: 'coordinator, 2026-12-19: drawing documented modifiers that were silently ignored, so apps match what they declared'
---

- iOS draws modifiers BloomUI's SwiftUI runtime took as `{ self }` or lacked (`scripts/check-modifier-coverage.mjs`), as Android and the
  web draw them: `Avatar(…).tint(.blue)` the initials disc's fill and letter (the DOM's `bl-avatar-<tint>`); `TextEditor(…).keyboard(…)`
  the keyboard it asks for (a `TextField`'s `KeyboardKind`); `VStack { … }.wrap()` children flowing onto further columns where its height
  is bounded (`BloomWrapLayout` along either axis); `Dialog(…).detached(false)` the window's sheet in place of the floating one a phone
  presents; `VirtualList(…).headerFitsContent()` the header at its content's height across the list. Who writes them today:
  `.headerFitsContent()` Mention (Activity/ActivityScreen.bloom, Jobs/JobDiscoveryScreen.bloom), Allo
  (allo-channel-screens/AlloChannelScreens.bloom) and Inbox (search-list/SearchListPanel.bloom, subscriptions/SubscriptionsScreen.bloom);
  the others no app.
