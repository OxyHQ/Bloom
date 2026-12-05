---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- BloomUI's `Deck` (ADR 0008): several different panels side by side, each a card of the shared frame with its own screen, scroller and soft edge, in a row
  that scrolls along itself (the document has no vertical bar). The panels share the room that is left up to the widest (a panel that was resized keeps its
  width), `DeckState` holds them (their order, widths and histories, the active one) and saves them under a key. The DOM nodes `DeckRow`, `DeckPanel`,
  `DeckSeparator` (`role="separator"`, a drag or the arrow keys resize the panel before it, within its range) and `DeckHandle` (a drag moves a panel while the
  others make way, or the arrow keys, Home and End; announced through a live region) and their modifiers (`.panelId`, `.panelWidth`, `.panelGrow`,
  `.resizeRange`, `.deckActive`, `.onResize`, `.onMove`, `.revealPanel`, `.deckGap`, `.deckRadius`, `.deckSnap`). A new panel is scrolled into view once.
- A top toolbar drawn in a Deck's panel carries the panel's controls (`deckPanelActions`: its grip and its settings menu) at the end of its actions.
- `AppShell(deck:)`: a Deck takes the place of `main` from `lg`, in the room beside the sidebar, which keeps its width; below `lg` there is no Deck.
- `Tabs` is a row that scrolls along itself when it does not fit: no bar, its ends fade where there is more (a scroll-driven mask), and the chosen tab is
  brought into view when it changes.
- A scroll region is never larger than its cell (`.bl-scroll { max-width: 100% }`): a ZStack's centred cell gave a scroller the width of its longest row.
- A sticky panel card (`Card.pinned().sticky()`) is held its gap from the window's edge, as its frame is.
- A Deck panel can be split: `DeckParts`, `DeckPart` and `DeckPartSeparator` (a panel's screens one over the other or side by side, each with its own history, the divider between them resizable), and the drop zones of the old kit (`rest/grown/active` stages, lean, labels, RTL): a panel dragged by its grip onto another's body stacks into it (`DeckState.stack`, `split`, `unstack`, `closePart`, `resizePair`). `DeckHandle.onSplit`.
- A bounded `AppShell` (a Deck, a split) is as tall as the window whatever holds it (its root is `app-shell-bounded`: `100dvh`), and the page-level rules that tell a bounded shell from a document-flow page (`html:not(:has(#root > .bl-fill-h))`, 35 of them) take that root as a bounded one too: an app that puts its own stacks around the shell no longer gets its Deck panels sized to their content. A side column (the sidebar) is never taller than the window and scrolls inside itself.
- A Deck panel comes in from nothing (its size is a custom property the sheet reads: `@starting-style`, 380 ms) and goes out to nothing (the row keeps an inert picture of it while it narrows and fades); a resize by a key moves the panel the same way; reduced motion has none of it. A new panel is revealed once its size is reached.
- A `View?` prop read by `if let x = x` in a view's function is read once (DOM): a view is built each time its prop is read, and the one built for the test and never drawn kept its navigators and effects alive. `AppShell(deck:)` needs `scroll: .bounded`. A Deck draws each screen of a panel in the navigation core's `NavigationPanel` (a history of its own, saved with the panel); `@Environment(\.pathname)` is the active panel's.
- `AppShell(contextFramed:)`: the context panel is a column on the page's own fill (no card) by default, as Mention's right rail is; `true` draws it as a card like the main panel. `AppShell(footer:)`: a view at the foot of the main panel at every width (held at the window's bottom in the document, the foot of the panel in a bounded shell), for what the signed-out reader sees under the screen.
- `SVGIcon("M…", "0 0 24 24")`: a vector mark (a brand, a logo) of path data in a view box, filled with the foreground (`.foreground(…)` tints it), as large as its frame (the box's own shape: `.frame(height:)` gives it its width). DOM (`<svg>`) and Android (a `Canvas`).
- `DeckState.snapshot()`, `onSave` and `apply(_:)`: the Deck as plain data, handed to the app on every save, and a snapshot from elsewhere taken in (the app's sync does the transport).
