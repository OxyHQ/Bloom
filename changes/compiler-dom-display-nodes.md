---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM build draws the display, chat and list nodes the native app uses (before each was `B0960`):
  `Avatar`, `AgentAvatar` (the preset's still portrait), `Badge`, `Chip`, `EmptyState`, `Skeleton`,
  `SkeletonGroup`, `Card`, `Image`, `MessageBubble`, `TypingBubble`, `Markdown` (Bloom's own parsers: tables,
  task lists, streaming), `VirtualList` (a row closure, `.itemKey`, `.onEndReached`, `.scrollPosition(id:)`),
  `Submenu`, `ChatComposer`, and `.underlay`, with the modifiers each takes. The same `.bloom` draws on Android
  and the web.
- The DOM build keeps the stylesheet rules of a node only for a page that draws it: the `/*needs:…*/ … /*end*/`
  parts of `nodes.css` (the text field's, and each new node's) were minified away with their markers, so every page
  carried them.
