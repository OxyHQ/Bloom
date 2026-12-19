---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
existing: changed
approved: 'the coordinator, 2026-12-19: the apps get what they wrote (contentGrows fills the height, refreshable on the web, the keyboard put away on a tap on empty room, as Mention''s React Native app did)'
---

- Web: `ScrollView(…).contentGrows()` grows its content to the scroll's room, as Android draws it (a short page still fills it, its empty
  state centred or at its foot as written). Mention's screens that write it, to check on the web: Activity/PokesScreen,
  Composer/ComposeScreen, Feeds/FeedBuilderScreen, Feeds/FeedDetailScreen (two), Jobs/JobApplicationScreens, Jobs/JobDetailScreen,
  Jobs/JobEditorScreens, Jobs/MyJobsScreen, Lists/ListDetailScreen, Lists/ListMembersEditor, LiveRooms/LiveRoomScreen,
  Moderation/AppealScreen, Moderation/LabelerDetailScreen, Search/SearchScreen, Session/Supervision.
- Web: `ScrollView(…).refreshable({ refreshing, onRefresh, onPull })` is the pull past the top a list's is (`refresh.ts`). Mention's, to
  check on the web: Activity/PokesScreen, LiveRooms/LiveRoomsScreen, Moderation/AppealScreen, Moderation/LabelerDetailScreen,
  Moderation/LabelersScreen.
- Android and iOS: `.keyboardTaps(…)` on a scroll view, a scroll area, a list and a chip row is drawn (React Native's
  `keyboardShouldPersistTaps`): `handled` puts the keyboard away on a tap nothing in the scroll takes (the room between its views) and
  keeps it up for a control's; `never` puts it away on every tap; `always` keeps it up. Mention's `.handled`, to check on the Pixel:
  Composer/ComposeBox, Composer/ComposeReferences (two), Jobs/JobApplicationScreens, Jobs/JobEditorScreens.
