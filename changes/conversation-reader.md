---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'Use ConversationScreen with ConversationMessage and ConversationInput'
---

- Use `ConversationScreen` and `conversationPageToolbar` for a reader that
  can share the window with a list. `ConversationFavorites` lays out pinned
  rooms in the available column. `ConversationMessage` and `ConversationPhoto`
  share message runs, media, selection and delivery animations.
- `ConversationInput` takes the host's draft, labels and optional media actions.
  It owns the camera, voice recorder and preview until handoff. A reader with
  permanent actions can omit the tab bar in `PanelTabs`.
- `ChatTranscript` accepts `style: .plain` for a centered date with no capsule.
