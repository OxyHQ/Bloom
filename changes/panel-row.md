---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`AppShell(independentPanelColors:)`, `PanelRow(navigation:)`, `PanelNavigation`, `panelDestination`, `Sidebar(columnToolbar:)`, `ThreadPanels(navigation:)`, `ShellPanel(bottomToolbar:)`, `PanelTabs`, `IslandRow`, `ListRows`, `ThreadList`, `SearchIsland(focusOnAppear:)`, `AvatarRow`, `PhotoCover`, `MessageContextMenu`, `ThreadPanels`, `CompactReader`, `ThreadInspector`, `ConversationBar(floating:)`, `ThreadRow`, `MessageBalloon`, `.bottomToolbar(.tabsWithAccessory)`'
---

- BloomUI's `AppShell` module adds `PanelRow` for panels with a shared gutter, `ShellPanel` for a clipped
  surface containing the toolbar and content, and `IslandRow` for independent groups of controls.
- A `PanelNavigation` on `PanelRow` or `ThreadPanels` adapts a sidebar to the space left for
  the list, reader and inspector. The narrow rail keeps its labels available to assistive
  technology. The optional `Sidebar(columnToolbar:)` slot follows the visible column width.
- `PanelTabs` keeps a pane and its scroll position in place when its bottom bar switches
  between tabs, search and contextual actions.
- With `.bottomToolbar(.tabsWithAccessory)` the tabs fold away on scroll while the accessory
  stays in reach on Android and the web. iOS keeps its usual tabs.
- `CompactReader` lets a workspace keep its page mounted while a tool is open on a compact
  Android screen. The Back preview shows the page that will receive focus.
- `ThreadPanels` and `ThreadRow` share the list and reader layout across chat and mail. The
  `Conversation` module adds `MessageBalloon` for grouped messages. `IslandRow(featured: true)`
  gives a solid primary control more room than its glass neighbours.
- `MediaShelf` uses the same inner insets and hidden scroll track as `MediaStrip`.
- An optional `ThreadInspector` opens details alongside a split reader or in a sheet on a compact
  screen. `ConversationBar(floating: true)` gives replies and notices a glass surface over the thread.
  Its optional `attachment` shares the reply row and can be dismissed separately.
- On the web, `AppShell(independentPanelColors: true)` keeps a screen's palette in its own
  panel. Navigation and neighbouring columns retain the app palette.
- The panel's optional `bottomToolbar` gives a conversation editor, a search row and a
  player the same measured overlay and glass. `ThreadPanels` accepts separate toolbars
  for the list and the reader.
- On Android and the web `MessageContextMenu` presents a message, its quick reactions, an
  optional emoji picker and its actions together. On the web it also supports right click
  and Shift+F10.
- The action capsules in chat and mail keep the full row height throughout a swipe and share
  the exposed width. A full swipe can run a non-destructive action. Destructive actions still require a tap.
- `MessageLine` keeps group portraits and selection marks aligned. `MessageReaction`
  opens the message's choices from an existing reaction. `MessageMenuAction` and
  `MessageReactionPicker` describe the actions and the optional picker.
- On the web, a model created in another file keeps its methods when two
  files use each other's declarations. Calls on the model reach its store.
- On iOS, optional toolbar builders keep the modifiers of the views they
  return. A toolbar can forward that builder to another panel.
- `ListRows` keeps the inset and row gap outside each swipe target. `ThreadList` uses it in wide and compact readers. `SearchIsland(focusOnAppear: true)` focuses a field opened from a search button.
- `AvatarRow` measures the visible group of overlapping portraits. `PhotoCover` blends a photograph into the surface below it.
