# Changelog

## 3.12.0

### Added

- `.elevator`, `.parking`, `.pets` and `.luggage` (Material's `elevator`, `local_parking`, `pets` and `luggage`, outline and filled),
  the glyphs of a home's features and of a vacation rental.

## 3.11.1

### Fixed

- In a short panel, adaptive composer suggestions scroll across one row so the
  welcome card above the editor stays reachable. Taller panels keep the list.
- A web text field shows a new draft after the Android keyboard closes without
  ending composition. Choosing a suggestion also fills an empty composer while
  the keyboard stays open. Other updates leave marked text to the input method.
- A web toolbar keeps a lone title visual centred. When the panel narrows,
  a button reading its available room fits beside the title even during a
  width animation. Fixed commands still fold into the overflow menu.

## 3.11.0

### Added

- `Carousel(width:gap:)` (`peek`): each item's own width and the room between two items' edges, so pictures of different shapes sit
  close at each other's edges (a TV's ambient photo carousel, as Instagram TV's) instead of one `step` apart; `carouselEdgeOffset`
  places them.
- `ConversationEditor` binds a conversation draft to a shared editor with optional
  attachments, suggestions and dictation. `ConversationMessage` accepts quoted
  replies, a desktop action menu, reactions and temporary, nonselectable lines.
- A bounded `AppShell` can pair `keepRail` with `drawer: .reveal` and use
  `SidebarCloseButton` in its drawer. Pass `keepRail: threadSplit()` to keep a
  short landscape phone in a single pane.
- `.font(.hand)` on the DOM: the text's or the run's face is `var(--bloom-font-hand)`, the root token `Caveat, cursive`,
  which the stylesheet keeps (`/*needs:hand*/`) only for a page that names the face.

### Fixed

- A filling sheet with its own scrolling content sizes its background to the
  whole sheet. A welcome deck scrolls above an inset composer without leaving a
  second scrollbar, and uses the supplied heading, summary and detail views.
- A visible sidebar and a modal drawer now follow the same layout decision
  when a window resizes. A docked list leaves the page interactive.
- When a conversation drops a line, it also drops that line from the selection.
- `TVShell`: the app starts with the focus on the page's default view again (a hero's Play). `TVShell(cover:)` asked the page's
  section itself for the focus, which undid the section's default focus at start; it now asks a box around the section, and only
  when a cover that was drawn goes away.

## 3.10.0

### Added

- `.environment(adaptiveControls, true)` reserves 44 CSS px targets under a coarse pointer
  or below 768 CSS px. It aligns menu items, toolbar buttons, tabs and search fields, enlarges title and
  identity text, and keeps the solid button's foreground and fill paired over glass.
  Wide screens with a fine pointer retain compact sizing.
- Set `.environment(adaptiveGalleries, true)` on an app or panel to present its galleries over a dark, blurred view of the current screen. An explicit `.style(.overlay)`, `.style(.page)` or `.style(.adaptive)` takes precedence. A desktop window keeps its active image and keyboard navigation when resized. The thumbnail strip follows the current page and keeps the caption and count in view.
- A matched sheet can grow from the menu that opened it. The web renderer
  supports `.menuStyle(.prominent)` and a sheet's `.backdrop(.clear)`.
  Focus returns to the same trigger even when resizing swaps the presenter.
- Disposing a camera preview stops late streams without interrupting the next lens.
  A disconnected lens disables capture even if playback is still starting.
- Use `ConversationScreen` and `conversationPageToolbar` for a reader that
  can share the window with a list. `ConversationFavorites` lays out pinned
  rooms in the available column. `ConversationMessage` and `ConversationPhoto`
  share message runs, media, selection and delivery animations.
- `ConversationInput` takes the host's draft, labels and optional media actions.
  It owns the camera, voice recorder and preview until handoff. A reader with
  permanent actions can omit the tab bar in `PanelTabs`.
- `ChatTranscript` accepts `style: .plain` for a centered date with no capsule.
- A `GroupedSectionItem` can announce selection and checked states with `.accessibilityState(…)`. A radio row can now expose the same state it shows in its leading indicator.
- `ThreadPanels(resize:)` adds an adjustable divider with a saved width.
  `ThreadViewport` lets a virtual list use the same swipe bounds as `ThreadList`.
  `MailRow(rowKey:)` uses the thread layout and keeps attachments, selection
  and menu actions together. `ToolbarAction(destructive:)` retains the
  destructive appearance when a command moves into More.
- Inside a `PanelRow`, an inline toolbar title and status fit the height of the controls beside them.
  An `IslandRow` aligns single-line fields, buttons and button groups at the regular toolbar height.
- With `.tabsWithAccessory`, the tabs and their companion slide away together on scroll. The bar's own
  accessory keeps its width and stays interactive. Keyboard focus in the row keeps it open.
- A panel-scoped overlay in `PanelRow` can float over messages or artwork. Bloom measures its
  height and keeps the last item clear. Each panel can inherit or override the app palette
  without recolouring its neighbours.
- When a conversation panel gets short, the portrait sits beside the title and longer drafts
  scroll inside the editor, leaving room to read the last message.
- On the web, `AppShell(independentPanelColors: true)` keeps a screen's palette in its own
  panel. Navigation and neighbouring columns retain the app palette.
- The panel's optional `bottomToolbar` gives a conversation editor, a search row and a
  player the same measured overlay and glass. `ThreadPanels` accepts separate toolbars
  for the list and the reader.
- On the web `MessageContextMenu` presents a message, its quick reactions, an optional
  emoji picker and its actions together. It supports touch, pointer and keyboard input.
- On the web, `.onPinchBegan` reports the initial two-finger midpoint or Ctrl-wheel pointer position once before the first zoom update.
- `.dragIndicator(.handleOnly)` lets a sheet use its dismissal handle in
  place of the automatic toolbar close. The default stays `.visible`.
- `Icon(.voiceMode)` makes the Gemies voice-mode artwork available to
  every app without bundling a separate image.
- `TVShell(cover:)`: a whole-screen page over the TV shell (a sign-in). The page and the rail stay drawn under it, hidden and out of the
  focus's reach, and when the cover goes the focus returns to the view of the page it left (the page's section remembers it), where a
  sign-in drawn inside the page left nothing focused until a key was pressed.
- Bind a field's insertion point with `.caret` to keep editing in place across a layout change. On the web, `.accessibilityState(current:)` identifies the current page within a `.role(.navigation)` landmark.

### Fixed

- iOS dialogs size short content to fit and scroll overflow once. A detached panel without a navigation stack can display its own top toolbar. Transparent fills preserve their alpha, and local gallery URLs resolve to bundled images.
- On iPad each in-page toolbar stays in its pane. A fill-width pane respects its size limits, and a fixed-height action that fills the sidebar keeps its full hit area.
- Android gives a screen inside a scrollable dialog a finite viewport and keeps a single scroll owner. It uses the same resource lookup for a gallery thumbnail and its full image. On the web, closing an overlay can restore focus to a uniquely identified replacement for its opener.
- A search field in the panel toolbar and its list keep separate space when the keyboard opens. An expanded sidebar action keeps its label and collapses to one button in a rail.
- On the web a slot can report its size and available toolbar space. A photo caption can use that measurement across changes in width.
- An iOS app can play a local MP4 named by a literal public path. Building the app skips imports used only by modules outside its dependency graph.
- A toolbar that starts wider than its panel now reports the available inner
  width to ToolbarActions, including padding and leading controls in both
  text directions. Lower priority actions go into More as the room narrows.
- Message selection preserves the bubble's line breaks and row height. Android and web distinguish a resting
  hold from an edge drag and keep following a range through the side gutter. Escape on the web restores the
  previous selection during a drag. `MessageReaction(selecting:)` keeps the bubble as the single focus stop.
- In a composer with custom actions the standard dictation, send and stop
  controls now match the size of the adjacent actions. The empty prompt
  and a one-line draft share the same vertical center as the controls.
- Composer suggestions share a single surface with aligned labels and
  room for two lines on small screens.
- A nested `cutout` on the web centres its own transparent area even inside
  an off-centre badge cutout. Leading toolbar labels can shrink to keep
  actions within the panel when system text is enlarged.
- Web dialogs start work in their body on presentation. A closed profile
  menu can no longer fetch private account data on page load. Reversing
  an exit keeps the same content. The completed exit cancels its tasks.
- On the web, a dialog or sheet that replaces the focused control between steps keeps the keyboard inside the active panel. Focus moves to the visible heading when one is available, including when a nested dialog closes after its opener has gone.
- A disabled initial action leaves focus inside the dialog. Escape can only close the layer that received it, even when a child handles dismissal itself.
- A cached view waiting to mount no longer opens a duplicate dialog over the active view. Initially visible dialogs and sheets still open when their host mounts.
- Side panels respect `.frame(maxWidth:)` and slide from the correct edge in right-to-left layouts. Without an explicit width or limit, they retain the 460 px default and the existing window gutter.
- On the web a `Divider(Text("OR"))` in an `HStack`, or with `.axis(.vertical)`, draws its label centred on a vertical line, the line above and below it, instead of squeezing the label into a 1 px wide row.
- Gallery uses the screen toolbar's control sizing, glass and safe insets. The adaptive viewer
  draws its title and count directly on the toolbar gradient. Both stay centred
  even in a browser with no share sheet. On Android the photo stays
  visible until its thumbnail takes over.
- On Android, the blur behind a gallery, sheet, menu or dialog follows the
  transition even when the presenting screen has stopped scrolling.
- `GetTheAppQR`: the code is drawn on the card itself (`QRCodeView`'s default `.surfaceFill`, what a `Card` gives what it holds), not on
  `.raisedFill`, the level above the card, which showed as a lighter box of its own inside the card in the corner and in the dialog.
  `QRCodeView`'s `fill` says so: leave it on `.surfaceFill` for a code on a card.
- `TextEditor` honours its explicit type ramp. A view using `.id` keeps its editor and selection during unrelated model notifications and redraws when its key changes.
- On the web, a label placed with `.layerAlignment(x:y:)` after an image or a gradient in a `ZStack`
  now paints above it, following the order of the layers.
- On the web a row with `.link(href)` inside a stack over a background receives
  presses across the entire row, including its label, padding and spacers.
  The keyboard can focus a full-width linked row in a column and activate it with Enter.
- A full-height web panel inside navigation fills the viewport, even on
  first opening an empty conversation. Returning to a scrolling page
  releases the height of a panel kept in the background.
- A helper that chooses between views with a simple switch or an early
  return keeps its current view when the data changes within the same
  case. Sending a message can now keep the same editor and keyboard.
- Android web keyboards can mark a word in a restored draft. After an
  explicit send, the editor follows the app's clear even if the keyboard
  keeps composing. An unsuccessful send leaves the draft in place.
- On the web, sidebar items leave the selection animation to the indicator. A selected
  item keeps its colour during the first paint. Press feedback follows reduced motion.
- A popover with a fixed-width child keeps even insets when it reaches the edge
  of a narrow window. Its content can still scroll vertically.
- A full-width grid keeps its padding inside the available width. Buttons resolve opacity
  on named colours the same way as other surfaces.
- A conversation with a bounded scroll area can reach its first message and tracks the
  last row above a resizing composer while the reader is at the end.
- A scroll viewport inside a layered stack accepts input across its full surface, including
  over artwork. A sheet using the built-in toolbar keeps the content's natural height.
- A toolbar follows the scroll of its own panel. A horizontal shelf or a neighbouring
  panel leaves it in place. Replying from a message menu can focus an existing editor.
- Compiled library views now keep a two-way binding for editable values on the web.
- A bottom bar around a web navigation stack uses the panel's mode when
  the active route has no request. Closing Search addresses the same
  declaration. Changing the pane count keeps the reader and its fields mounted.
- On the web, changing tabs or clearing a badge keeps the toolbar's icons
  and profile photo in place. A tab list is read once per update. Renaming
  or resizing an avatar keeps the same decoded picture.
- Changing sections reopens a folded panel bar and restores the reading
  position of a shared web viewport without scrolling a covered tab.
- Closing panel search returns keyboard focus to the tab that opened it,
  including in bars with a compose button in place of a search button.
- On the web, `Search` exposes an editable searchbox. Clear resets the bound text and keeps focus
  when the app supplies no handler. Escape clears a regular query before dismissing the dialog.
  A submitted query in a floating toolbar can be cleared without reopening the keyboard first.
- A field requesting focus as a drawer closes receives the caret once the panel becomes interactive.
- Extra-large text fields preserve their 56 px height on desktop and touch screens. The editor
  honors the field’s explicit text weight.
- Returning from a detail inside web `TabContent` restores keyboard focus
  to the control that opened it, without scrolling or taking focus from
  a toolbar or a field outside the page.
- The panel hosting a dock stays still when it opens, so the first tab
  action can start immediately without shifting the bars. Search controls
  in a column share the available dock width.
- On the web a toolbar over a cover reaches the same opacity as a list toolbar.
  A bottom toolbar owns its gradient even when it contains a tab bar. Switching
  to an editor keeps the same fade above the controls.
- A panel passes the bottom inset to grouped controls once, including when
  switching between search and composition. A long placeholder stays on one
  line in a narrow composer. The draft can still grow as the person types.
- On the web, search in an untitled toolbar sits between the leading and trailing actions.
  Overlay controls respect physical left and right safe areas in landscape.
  Safe area padding adds to a view's logical and physical spacing in either modifier order.
  A button label with its own text style keeps the specified type size and line height.
- A long centred title fits between its toolbar controls. Hovering a field or a link
  only changes its appearance on devices that support hover.
- On the web, `VirtualList` refreshes a changed value under the same key while
  retaining the row's state. Repeated keys no longer leave extra rows or active
  listeners behind when a list changes.
- On the web, a view with `.frame(width: .full, maxWidth: …)` now follows its column's alignment when the maximum leaves free space. This keeps centered grids and the content above a list aligned on wide screens.
- On the web, `ContextMenu` keeps its positioning point out of the tab order.
  Shift+F10 and the menu key open the actions from the focused row. Escape
  restores focus to that row, including inside a scrolled panel.
- A gallery open during a rotation keeps its selected item, the scroll position below the viewer and the control to return to on close. When a drawer closes at the same time as its column folds, focus follows the same named action within the navigation landmark.
- A group that opts out of both hit testing and accessibility keeps its toolbar controls out of pointer and keyboard navigation until it returns.
- The web runtime delivers a viewport change to responsive views together, avoiding transient focus changes between a sidebar search and its panel.
- When several views resize together on the web, Bloom measures their final layout before animating any of them. A shrinking action and its expanding neighbour now meet without leaving a gap or jumping at the end.

## 3.9.0

### Compatibility

- The spec's `CategoryBar` node is gone: no renderer drew it (the DOM stopped at B0960, Compose and SwiftUI had none). It is BloomUI's
  now, `import CategoryBar`, drawn on every platform.
- The spec's `ColorSwatchPicker` node is gone: no renderer drew it and no app wrote it. It is BloomUI's now, `import ColorSwatchPicker`,
  drawn on every platform.
- The spec's `GuestPicker` node is gone, with the `guestPickerSize` tokens only it took: no renderer drew it. It is BloomUI's now,
  `GuestPicker` in `import HomeSearch`, on BloomUI's Stepper.
- The spec's `HomeSearchBar`, `SearchModeTabs`, `PropertyTypePicker`, `PropertyTypeSelector`, `SavedSearchCard`,
  `StaySearchCompact`, `StaySearchPanel`, `StaySearchStep` and `DestinationSuggestions` nodes are gone, with the
  `searchModeTabsStyle` tokens and the `.highlightedIndex()` modifier only they took: no renderer drew them (the DOM stopped at
  B0960, Compose and SwiftUI had none). They are BloomUI's now, `import HomeSearch`, drawn on every platform.
- The spec's `MapControls` and `MapSearchAreaButton` nodes are gone, with the `mapControlsAlign` tokens and the `.tilted()` modifier
  only they took: no renderer drew them (the DOM stopped at B0960, Compose and SwiftUI had none). They are BloomUI's now,
  `import MapOverlays`, drawn on every platform.
- The spec's `RangeSlider` and `ChoiceList` nodes are gone, with the `.optionBox()` modifier only `ChoiceList` took: no renderer drew
  them (the DOM stopped at B0960, Compose and SwiftUI had none) and no app wrote them. They are BloomUI's now, `import RangeSlider` and
  `import ChoiceList`, drawn on every platform.

### Added

- BloomUI's `AgentLog` exports the parts its logs are built from, for an app's own log (a thought panel): `AgentLogRow(last:, inset:,
  content:)` (a row that opens as it arrives, beside its guide), `AgentLogGuide(last:, width:)`, `AgentLogWorkingRow(label:)` (the
  running tail, off the guide) and `AgentLogShimmerText(text:)` (a line still being worked on, the highlight crossing it every 3.4 s);
  `AgentTurn`'s `ShimmerLabel` is public, the one shimmer both draw. Each part reads reduced motion itself, as the kit's
  `useAgentLogMotion` did for a log. `TaskList` and `WebSearch` draw from the same parts, unchanged.
- `m$badge(view, badge)`, `.badge(Badge(…))` on the DOM: the view and its badge in one grid cell (the overlay's `.bl-overlaid`), the badge
  on the corner its `.placement` names (`data-placement`, in CSS), its edges 4 past the view's. Before, `.badge` on a view was B0960.
- `BarListItem(highlighted:)`: the row the reader is looking for (a listing's price band among its area's), its bar in the primary
  colour and a home glyph before its semibold label ([the chart cards](docs/chart-cards.mdx)).
- `BarListTab` takes its own `metric` and `metricLabel`, over the card's: one tab of a `BarListCard` can print its rows' shares of a
  count and another its rows' values (a rent, through the card's `format`). A tab that names neither shows the card's, as before.
- `ChangesViewer` takes `PatchView`'s line comments for every file: `selection: ChangedLines?`, `onSelectLines: { lines in … }`,
  `annotated: [ChangedLinePoint]` and `annotation: { at in … }`, each naming its file's path. `ChangedFileSection` takes `PatchView`'s
  own (`selection`, `onSelectLines`, `annotated`, `annotation`). A file with an annotated line starts open.
- BloomUI's Code draws the files an agent changed, ported from the kit's changes viewer: `ChangesViewer(changes:)` with a toolbar
  (Unified or Split, Wrap lines, Collapse all / Expand all), a tree of the files when there is more than one (`ChangesFileTree`,
  `fileTreeRows`), and a folding section per file (`ChangedFileSection`: its `A`/`M`/`D`/`R` mark, path, `DiffStat`, copy and chevron,
  its patch while open or why there is none), the first 600 changed lines open; `PatchView(layout: .split)` lays the old and new files
  side by side (`patchSplitRows`). `ChangedFile` is the app's file and patch.
- `PatchView` takes comments on its lines, as the kit's patch did: with `onSelectLines` each line's number is a button ("Comment on line
  12"), a second pick while a run is marked extends it, the run (`selection`) is drawn on the accent's fill, and `annotated` lines draw
  `annotation`'s view under them whatever the page. `selectDiffLines(patch, range)` reads a run back for the app's comment: its ends,
  its lines as a person names them and its excerpt, at most 200 lines (`DiffLinePoint`, `DiffLineRange`, `DiffSelection`).
- BloomUI's Code draws one file's unified patch: `PatchView(patch:, wrap:)`, the kit's patch lines ported from Gemies: each line's
  number in a column as wide as the largest, its sign and its code in the monospaced face at 12 on 18, added lines on the success
  subtle fill and removed ones on the error subtle fill, hunk headers and notes on the muted fill, 400 lines at a time with "Show N
  more lines", wrapped or scrolling sideways; `patchLines(_:)` reads a patch into its numbered lines. One `.bloom` source for the web,
  Android and iOS.
- Android: `Avatar(…).verified()` draws Bloom's verified mark at the avatar's bottom trailing corner and `TextField(…).suffix("%")`
  its words after the input, as the web does; the Kotlin backend reported both as not supported and drew neither.
- `ConversationLines(reveal:)`: a line brought into view and marked (find in the thread, a search result, the source a reply quotes),
  scrolled to the list's top and ringed in the accent, 2 wide and 4 out at a 16 corner (an outline: nothing moves); `held` keeps the
  mark while the reveal is the list's, else it fades after a moment (1.6 s); a new `token` reveals the same line again. On the web,
  Android and iOS from BloomUI's one `.bloom` source.
- `ConversationLines(latestLabel: "Scroll to latest")`: the thread's button down to its end shows whenever the reader is above the end,
  not only once lines arrive while they are away. It is drawn as its arrow alone, with these words as its label, and "new messages"
  (`newMessagesLabel`) still says so when lines did arrive. `conversationJumpLabel(away:arrived:newMessages:latest:)` is the rule.
- `conversationToolbar(…, accessory:)`: a row under the conversation's top toolbar, part of the bar (the toolbar's `.accessory`), drawn
  only when it is given, so a thread's find bar or its turn list sits there; before, the function returned a `View` that `.accessory`
  could not be chained on (B0501).
- `Avatar(…).live()` and `.liveBadge(…)` on the DOM (`.bl-avatar-live`, `.bl-avatar-live-pill`): the live ring in the error colour
  inside the disc's edge and the LIVE pill hanging from its foot, as on Android and iOS. Before, `.live()` was B0960 and `.liveBadge`
  did nothing.
- `Divider().axis(.vertical | .horizontal)` on the DOM: the line's own direction over its stack's (`data-axis`), as Android's.
- `EvictionReportCard` and `EvictionTimeline` (BloomUI's `Eviction` module, `import Eviction`), ported from the kit's code. The report
  card is a published report of an upcoming eviction: its status, day, time and how far off it is, the COARSE area (it has no field for
  a door number), the household's chips, the description, the support counters and the attend, share and contact actions, with the
  community-verified mark. The timeline is a case's history: Tenancy's `TenancyTimeline` with a glyph and a tone per kind and the
  source beside each date. One `.bloom` source draws them on the web and Android; their words are catalog keys (`eviction.*`) with
  English defaults, and the mappings are plain functions with their tests.
- `FileMessage` takes the ink of the bubble it sits in: its `tone` is now optional, and left out it is the bubble's, which the bubble
  sets for its content (`messageMediaOutgoing`, an environment value). Conversation's person's bubble sets it, so a file chip in
  it is in the bubble's on-primary ink with no argument, and a bubble an app draws itself sets `.environment(messageMediaOutgoing,
  true)`. A `FileMessage` given its `tone` is drawn as before.
- `Grid(…).flow(.columns)` on the DOM (`m$flow`, `grid-columns.ts`): one stack per column, each taking every `columns`-th cell,
  top-aligned and `spacing` apart, as Android draws it. CSS still chooses the columns (`auto-fit` over `.minCellWidth`, at most
  `.columns`); each cell is placed in its column and spans its height in 1px rows (`dense`), written when sizes are known, before the
  frame is painted. Before, the DOM renderer did not draw it (B0960).
- BloomUI's `Listing` module (`import Listing`), the kit's listing card family ported from its code and drawn on the web and Android
  from one `.bloom` source: `ListingCard` (a home in a results grid: its photos paged with dots and, on the web under the pointer,
  previous and next buttons; title, rating, subtitle, location, dates, facts, price lines and total; the badge and status pill; the
  heart as a sibling of the card's link; a link by `href`, `onPress`, a long press or right click; `hoverZoom`; vertical, horizontal
  and compact; its skeleton), `ListingCardGrid` (columns by its own width through Bloom's `Grid`) and `ListingCardGridSkeleton`,
  `Shelf` (a titled row that scrolls sideways, with Show all) and `ShelfSkeleton`, `ListingFavoriteButton`, and the plain functions
  they compute with (`listingCardName`, `listingPriceLines`, `listingGridColumns`…), with their tests.
- A listing's page in BloomUI, on the web and Android from one source, ported from the kit's code
  ([a listing's page](docs/listing-details.mdx)): `ListingDetails` (`ListingHeader`, `ListingHeaderAction`, `ListingPhotoGrid`, `HostCard`,
  `AmenityList`), `ListingActions` (`RentalActionCard`, `SaleActionCard`, `MortgageCalculator`, `ListingActionBar`, `computeMortgage` and the
  cards' shell and parts), `PropertyInsights` (`PriceEstimate`, `PricePerAreaComparison`, the verdict and the bar's geometry) and `RatingSummary`.
  Every word has an English default under its key and takes the app's own. No shadows: the action cards are Bloom's card with its rim.
- Glyphs from Remix for a listing's page: `.calculator` (the sale card's mortgage line), `.car`, `.restaurant`, `.capsule`,
  `.stethoscope`, `.shoppingBasket`, `.seedling`, `.mac`, `.rectangle`, `.loopRight` and `.deleteBin6` (amenities and the services nearby).
- BloomUI's `MessageMedia` module (`import MessageMedia`): `FileMessage(name:, mimeType:, tone:, style:, transfer:, progress:, failed:,
  onPress:, onDownload:, onCancel:, onRetry:)`, a file in a message with its kind's coloured disc and glyph, its name and
  "2.4 MB · PDF" meta line and its transfer, and `StickerMessage(source:, animation:, size:, label:, sending:, failed:)`, a sticker with
  no surface, ported from the kit's message media and drawn on the web, Android and iOS from one source; `fileKindFor`,
  `fileTypeLabel` and `fileMetaLine` are its rules. Glyphs `.fileSlides`, `.fileZip` and `.fileAudio` (Material) join the set.
- The DOM runtime's `forgetUnusedWarnings()` forgets the warnings `Bloom DOM: .x() does nothing on this node` already given, so a
  harness that mounts many views (the modifier coverage guard's) reads each view's own: the runtime warns once a page for each
  modifier and kind of node.
- `.inPage()` is declared as meaning something on iOS alone: a top toolbar is its page's own on the web and Android, and only iOS
  has a system bar to draw Bloom's in place of.
- The DOM navigator's `beside` routes (`navigationRoot`'s seventh argument): paired with their opener as `related` routes are, drawn by
  `presentRelated`'s beside row where both fit, and pushed over the opener (`PushedWhenNarrow`: the opener covered, never a sheet)
  where they do not.
- `m$onTap(view, point => …)`, `.onTap { point in … }` on the DOM: a pointer's click on the view (`detail` above 0) given its offset in
  the view's box (`[x, y]`, px from the top left corner); a click the keyboard makes and a click on a control inside the view are not
  taps, and the view takes no role or tab stop.
- `RatingBar` and `RatingInput` (BloomUI's `Ratings` module, `import Ratings`) and `PlaceReviewSummary` and `WriteReviewPrompt`
  (BloomUI's `PlaceReviews` module, `import PlaceReviews`), ported from the kit's code. A rating bar is one row of a breakdown (its
  label, a 4 tall accent `Meter` of its scale and its value); the rating input is a review form's star picker (a radio group of 24,
  32 or 40 stars, a hover preview, no half stars and no clearing). The place summary is the top of a building's reviews (the score
  with its title and count, category bars in two columns where they fit, the deposit and recommendation lines); the prompt invites a
  past tenant to write one. One `.bloom` source draws them on the web and Android; their words are catalog keys (`rating.*`,
  `placeReviews.*`) with English defaults, and the numbers are plain functions with their tests.
- The DOM's top toolbar follows its root leading (`environmentValues.rootToolbarLeading`) instead of reading it once: a value that changes
  builds the control again in the same slot, first in the row, so a state's own control can take the shell's place and give it back. A
  value that never changes draws as before; a sheet's or a dialog's toolbar still draws none.
- `environmentValues.rootToolbarTrailing`: a builder a shell gives the views it holds (`.rootToolbarTrailing { … }`). Every top toolbar built there,
  a pushed screen's too, ends its trailing row with its own (`.bl-top-toolbar-root-trailing`), after the screen's actions; a sheet resets it, and a
  dialog, a section and a media toolbar draw none.
- A bounded `ScrollArea` can follow its end, as a command's output does: `.defaultScrollAnchor(.bottom)` opens it at its end and
  keeps the end in view as the content grows while the reader is there (scrolled up, nothing moves under them);
  `.onAwayFromBottom { away in … }` says when the end has left the view (more than a line, 24) and come back, for a "Jump to
  latest" button; `.scrollToEnd($jump)` is the request that button writes: the area goes to its end, follows again and writes
  `false` back. The web anchors it in CSS with an end mark, as a list's (`overflow-anchor`, `scroll-initial-target`, the
  browser's observer of the mark); Android offsets its scroll to the end as the content grows; iOS takes SwiftUI's
  `defaultScrollAnchor` and a `ScrollViewReader`, and tells `onAwayFromBottom` from iOS 18's scroll geometry.
- `.armchair`, `.doorOpen`, `.hotel` and `.sofa` (Material's `chair`, `door_open`, `hotel` and `weekend`, outline and filled), the
  glyphs of the kinds of home a search and a listing offer (a studio, a room, a hostel).
- `m$hiddenBelow(column, w)`: every `Table` is an inline-size container (`bl-table`), and the first column asking for a width writes
  that width's one `@container bl-table (width < w)` rule of the page; the column's track (`0px`) and its cells' display (`none`, each
  of the first twelve cells in its own column's track, so no other cell moves) read what it sets, their own as the fallback.
- `TextEditor(…).showCount()` on the DOM (`m$showCount`): the count of the field's characters under it at its trailing end, 4 below,
  `count/maxLength` with a `.maxLength` (whichever the chain writes first) and the count alone without one, following the binding's
  text: caption 12/16 medium, tabular numerals, the faint ink, the error's while the field is invalid, as the kit's textarea footer.
  Before, the DOM renderer did not draw it (B0960).
- `WebSearchSource(brand:)` and `webSearchBrand(of: domain)`: a known site's source draws its own mark in its brand colour in place of
  its icon, as the kit's work log did (GitHub, GitLab, X, Reddit, Facebook, LinkedIn, TikTok, Spotify, Twitch, Notion,
  Apple, Microsoft, Google, Discord, Slack, Dropbox, Telegram, WhatsApp, Amazon; a domain is the site or one under it). The marks are
  glyphs declared once with their colour (`Icon(.github)`, `.gitlab.brand`…, Remix's); the black ones take the text colour.
- `WishlistCard` in BloomUI's `Listing` module, the kit's saved-collection card ported from its code and drawn on the web and Android:
  a square cover of its first photos 2 apart (one, two side by side, one tall beside two, two by two; empty, the collection's colour
  holding a view), the name with its glyph and the description, a link by `href` or a button by `onPress`
  (`wishlistCoverColumns`, `wishlistCardName`, with their tests).

### Changed

- `Tabs(…).pressOpenTab(.reselect)` on the DOM: the open tab pressed again takes the screen the strip is in back to its very top (the
  navigator's `scrollToTop`) and no longer gives the app its value again; `.report`, the default, still does. Before, the DOM ignored
  the modifier. Mention's screens that write it: Activity (`components/Activity/ActivityScreen.bloom`), Saved
  (`components/Home/SavedScreen.bloom`), Explore (`components/Search/ExploreScreen.bloom`), Topic
  (`components/Search/TopicScreen.bloom`) and Watch (`components/Watch/WatchScreen.bloom`).
- A `Popover` with no width of its own is as wide as its content on the web and Android, as SwiftUI's is on iOS (at most the window
  less 8 each side); it was as wide as the view it hangs from and clipped what was wider. `.frame(width: .full)` keeps the old width
  for a list that belongs under its field (Mention's composer suggestions), and `.frame(width: N)` is still N.
  `.frame(width: .fit)` (BloomUI's HomeSearchBar panel) is what every popover now is; it still compiles and asks for nothing more.

### Fixed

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
- `Option(…).foreground(…)` on the DOM is the option's ink: its segment's label and glyph, its radio row's label (`segmented.ts`,
  `forms.ts`); `m$foreground` gives it to a node that takes it as its own. It coloured the option's template, which is never drawn.
- From 768 a docked sidebar takes the tabs' place (`AiChatShell`, and BloomUI's `AppShell` on it), which hid the whole bottom bar, so the
  view the app shows from anywhere (`BottomAccessory`: `CallDock`'s minimised call) had nowhere to go on a wide window. The bar now
  keeps that view alone at the page's foot where the tabs were, on its own capsule, the tabs, their companion and the composer still
  hidden; with no such view the bar is hidden as before. Android and iOS keep their tabs beside a docked sidebar, and the pill with them.
- BloomUI Calendars: `RangeCalendar`'s and `DayCalendar`'s panel is 328 wide only where it has the room. In a narrower place (a
  phone's sheet, a card's padding round it) it is that place's width: the twelve halves of the gaps between a week's days share what
  its seven 32 days leave, so the gaps give way alike and the days stay 32 (288 wide at a 320 window, 5.3 apart). Before, the panel kept
  328 and ran past its place's edge. At 328 nothing moves: the days are 12 apart and the week's ends at the grid's edges.
  The calendar stays as wide as its panels: it never stretches across its column, so its parent still places it (centred, leading).

## 3.8.0

### Added

- The DOM's live audio stream (`audio-stream.ts`, `AudioStream`'s externs: `audioStreamOpen`, `audioStreamStart`,
  `audioStreamPlay`, `audioStreamFlush`, `audioStreamMuteInput`, `audioStreamStop`) and its worklets
  (`audio-stream-worklet.js`); the audio session tells who waits for the sound when its holder lets it go (`whenAudioFree`).
- `DateFormat.timeZone(_:)` (Swift's `.timeZone(.specificName(.short))`): a date's time-zone name among its fields, in the zone
  `formatted`'s `timeZone:` names (else the device's), so a time written in another place's zone says which one it is
  (`.dateTime.hour().minute(.twoDigits).timeZone()` in New York is "1:30 PM EST"). `TimeZoneStyle` is the name at the date
  (`.specificName(.short)` "EST", `.long` "Eastern Standard Time"), the name for the whole year (`.genericName`, "ET") or the
  offset from GMT (`.localizedGMT`, "GMT-5"), as Intl's `timeZoneName` writes it: on the web through Intl, on Android and iOS as
  ICU's skeleton letters (`z`, `zzzz`, `v`, `vvvv`, `O`, `OOOO`).
- `.homiio`: Homiio's mark (the house), an Oxy drawing in the theme's ink like `.mention` and `.inbosh`, for the app's
  sidebar logo.
- `.bed`, `.homeHeart`, `.heartPulse` and `.contract` (Material's `bed`, `family_home`, `ecg_heart` and `contract`, outline and
  filled), the glyphs Homiio's sidebar draws for Stays, My home, Consumer Health Data Privacy and Terms (Remix's `hotel-bed`,
  `home-heart`, `heart-pulse` and `file-paper-2` in its Expo app).
- `htmlPlainText(_:)` (standard library `HTML`): HTML as the plain text a mail client shows for it, its lines kept (a `<br>`, a block
  and a list item end a line, paragraphs and headings leave a blank one, items start with `- ` or their number as `start`, `reversed`
  and `value` give it, a quote's lines with `> `, preformatted text as it is), read by `parseHTML`, never made live.
- BloomUI `ListingEditor` (`ui/Sources/ListingEditor`): `ListingQualityMeter` (a score ring, the checklist that takes the person to each open step, tips), with `listingQualityScore` and
  `listingQualitySummary`. BloomUI `SortableMedia` (`ui/Sources/SortableMedia`): `SortablePhotoGrid`, the photos in order with the
  cover's pill, a tile per upload in flight or failed (Retry), the add tile, move buttons everywhere and dragging with a mouse or a pen
  on the web. Ported from the kit's code; drawn from Bloom's nodes on the web, Android and iOS.
- `notificationOpened(data, href)`: a notification the page showed itself (a local one, with no service worker) is opened as the
  worker's are: the window moves to its route and its data reaches `Notifications.onOpen`, or waits for the first observer.
- BloomUI `Mail`'s `MailRow` takes, opt-in, choosing rows (`onCheckedChange`, `checked`, `selecting`, `selectionLabel`: the picture
  turns into a checkbox under a pointer and while chosen or choosing, a long press chooses, a press toggles while choosing), its
  actions (`actions: [MailRowAction]`, `onAction`: a "⋮" menu in the time's place under a pointer or the keyboard's focus, and a right
  click's menu, on the web) and swipes (`swipe: MailRowSwipe`: the action under each side, revealed by a short drag and run by a long
  one), from the kit's `ListItem` commands and `SwipeRow` ([Mail](docs/mail.mdx)). A row given none of them is drawn as before.
- The DOM's map (`map.ts`, `MapView`'s externs: `mapSession`, `mapSurface`, `mapOpen`, `mapStyle`, `mapCamera`, `mapAnchor`):
  maplibre-gl 6.21.0 vendored (`vendor/maplibre-gl.min.js`, BSD-3-Clause, `bun run vendor:maplibre`) and its tile worker as text,
  both fetched as chunks of their own the first time a map is drawn, the worker started from a `blob:` URL; the map's rules
  (`bl-map`) kept only on a page that draws one. `MapPriceMarker` and `MapClusterMarker` (`map-markers.ts`): Bloom's map markers,
  a pill with a hairline and no shadow, inverted when active, muted when visited.
- `.mouseDrags(false)`: a mouse (or a trackpad) never drags the view; a finger and a pen still do, so a row that swipes under a
  finger keeps, for a pointer, its clicks, its text selection and its hover. It changes what `.drag` and `.onDragEnded` hear, on the
  web (Pointer Events' `pointerType`) and Android (a mouse on a Chromebook or a tablet); SwiftUI draws it as it is
  ([modifiers](docs/bloom-language-modifiers.mdx#mousedrags)).
- The DOM's `AmbientField` takes `input` and `output` voice levels: each blob's colour is drawn in a swell (`.bl-ambient-swell`) that the
  level, eased in CSS (`--bl-ambient-level`), swells and a 900 ms pulse beats while there is a voice (`data-live`).
- The DOM's live audio stream says why it ended (`audioStreamOpen`'s `onStopped`: `requested`, `routeLost` when the microphone's
  track ends, `failed` when a worklet fails or the system closes its context) and mutes the call's sound in its playback worklet
  (`audioStreamMuteOutput`).
- The DOM's bottom bars draw the view shown from anywhere (`bottomAccessoryShow`, `bottomAccessoryHide`: `bottom-accessory.ts`) in their
  accessory, each bar building it in its own scope; a panel's bar (`.inPanel()`) draws none.
- The DOM's sound (`sound-player.ts`, `SoundPlayer`'s externs: `soundPlay`, `soundStop`): an `<audio>` element for a packed sound or an
  address; a ringtone claims the app's audio session while it rings.
- `printDocument(html:title:)` (Documents): prints an HTML document through the system's print dialog, the web from a hidden
  sandboxed frame that may not run script, Android from a `WebView` with JavaScript off through `PrintManager`. A mail client prints
  a message with it (Inbosh's Print) without its markup ever running as the app.
- BloomUI's [RichTextEditor](../docs/rich-text-editor.mdx): `RichTextEditor` (the standard library's `RichTextField` under its
  formatting toolbar: bold, italic, underline, strikethrough, the two lists, a link with its dialog, clear formatting; no toolbar where
  the field writes plain text) and `FormattingToolbar` (one `ButtonGroup` that folds what does not fit, measured on the row itself, into
  a More menu; `splitFormattingActions`).
- BloomUI's `Mail` gains `MailQuoteToggle` (the trimmed content's toggle, now public; `MailMessage` draws it as before) and `MailComposeSurface`: the frame a message is written in (the app's content, the attached files as chips, and
  Send, Attach, the app's actions and Discard), its title and close the presenting toolbar's.
- `TagField` takes `leadingLabel`, `trailing`, `tagLabel`, `isValidTag`, `keyboard` and `onTextChange`, a mail's recipients as a tag
  field of addresses. Without them it draws as before.
- `RichText` in the standard library: `RichTextField(html:controller:placeholder:label:lines:autoFocus:policy:)`, text a person writes
  with formatting, held as HTML in a binding, and `RichTextController`, what the controls around it act through (`toggle(.bold)`,
  `link(_:)`, `clearFormatting()`, `focus()`, the formats active at the caret, `isComposing`). The web writes in a `contenteditable`
  element (a paste is plain text, an app's value is drawn from its sanitised tree, the field's own value is never written back under
  the caret); Android writes plain text in `TextEditor`, shown from the HTML and written back as HTML (`controller.formats` is false
  there). `richTextFromPlain(_:)` and `richTextLinkURL(_:)` go with it.
- `environmentValues.rootToolbarLeading`: a builder a shell gives the views it holds (`.rootToolbarLeading { … }`). A top toolbar built there
  that is not a sheet's, a section's or a media's builds its own control first in its leading row (`.bl-top-toolbar-root-leading`, a box of no
  layout of its own); a dialog takes it away as it gives its close. With a Back in the row the stylesheet does not draw it, under
  `[data-no-back]` it does. It is the host's control, as Back is: a toolbar that holds only it is `data-toolbar="back"`.
- `FileBytes.share(_:name:mimeType:title:)`: hands a file of the app's (a `FileWriter`'s, `FileBytes.fetch`'s, a picked document's)
  to the system's share sheet as a file, not a link (expo-sharing's `shareAsync`): Android's `ACTION_SEND` of the file in the chooser,
  read by the receiving app through the app's file provider (`${applicationId}.bloom-files`, now also serving `cacheDir/bloom-files`
  in an app that uses `Documents`) with a read grant for that share only; the web's `navigator.share({ files })`. A browser that shares
  no files shows the file in a new tab, else downloads it, so the person always gets it. `FileShareOutcome` says which (`shared`,
  `dismissed`, `opened`, `saved`, `failed`).
- BloomUI's `Tenancy` (`import Tenancy`): the kit's tenancy cards, ported from its code, on the web and Android from one source.
  `LeaseSummaryCard` is a rental at a glance (the address, the parties, the period and its elapsed share, the rent, the deposit and
  the next payment with its status, the screen's actions); `RentPaymentList` the rent payments with the year's totals, as columns
  from the `sm` window and stacked rows below it, each with its status and an optional receipt button; `DocumentList` the
  tenancy's papers with their status and their Sign, view and download buttons; `TenancyTimeline` a history of events, complete,
  current or upcoming, in two densities; `MaintenanceRequestCard` a repair from the report to the fix (its category, priority,
  photos, the four stages as a timeline, the comment count and the screen's actions). Their words are `tenancy.` keys with their
  English as the default, every one replaceable by the app's ([the tenancy cards](docs/tenancy.mdx)).
- `Icon(.filePdf)`, `Icon(.fridge)` and `Icon(.tempHot)`, from Material (a PDF file, a kitchen appliance, a thermostat).
- `toast(…)` asks with two answers and waits for one: `secondaryAction:` with `onSecondaryAction:` is a second, quieter button before
  `action:` (the old kit's `cancel`: "Ahora no" beside "Buscarlos"), the two a row of their own (subtle and neutral, then solid in the
  accent, compact, 8 apart; after the title, or under the description), each running and taking the toast away; `persistent: true`
  keeps the toast with no timer until a button, its dismissal or `toast.dismiss` takes it away. On the DOM (`$toast`, `toast.ts`), in the host
  that draws the toasts (`.toastHost()`). A toast with only `action:` is drawn as before.
- A `@worker extern module` that throws a Bloom error value (a fieldless enum's case by its name, a struct as a plain object)
  reaches the page as that value, so `catch MyError.case` and `catch let e as MyError` match it across the worker; an `Error`
  still crosses as its name and message. `@oxy.so/bloom-language/dom/isolated-key` is the worker's side of `IsolatedKey`
  (`sealWithIsolatedKey`, `openWithIsolatedKey`, `createIsolatedKey`, `importIsolatedKey`, `hasIsolatedKey`,
  `deleteIsolatedKey`), whose keys a `bloom test` worker keeps on the test's side, so they outlive the worker.

### Changed

- BloomUI `Mail`'s `MailRow` swipes under a finger or a pen only (`.mouseDrags(false)`): a mouse clicks the row and reaches its
  actions by its "⋮" menu and a right click, as the kit's swipe row did (`useSwipeAvailable`). Only a row given `swipe:` changes.

### Performance

- The web colour engine derives its 255 sRGB boundaries once from the same
  transfer function as the colour channels, saving about 2.7 KB compressed.

### Fixed

- `AccordionTrigger(view)`: a heading titled by a view (a glyph beside its words) is drawn as the view on the web, Android and
  iOS, as the nodes page says. The DOM wrote the element as text (`[object HTMLDivElement]`) and Kotlin's `AccordionTrigger`
  took only a `String`, so an app with a view title failed to compile for Android. A string title is drawn as before.
- `parseHTML` reads a nested list as a browser does: an item of an inner `ul`/`ol` (or a `dt`/`dd` of an inner `dl`) closes only up to
  its own list, where it closed the outer item and list too.
- `Segmented(…).tabs()` builds for Android: the control is announced to TalkBack as a group of tabs and each option as a tab (as the
  DOM's `tablist` and `tab`), not as a choice of radios; it draws as before. The Kotlin backend refused the modifier ("the runtime's
  `Segmented` takes no `tabs`"), so an app that used it did not build for Android.
- Long counts on a glyph stay clear of the adjacent label, including in
  right-to-left layouts. The glyph keeps its size and position.
- The page background and browser chrome follow the root view's palette and light
  or dark mode even when an overlay or underlay wraps it. Colours chosen by the
  decorative layers stay local.

## 3.7.0

### Added

- BloomUI's `AgentTurn` (`import AgentTurn`): an agent's turn while it works, on the web, Android and iOS from one source.
  `AgentProgress(steps:completedCount:…)` is the plan's card that ticks its steps off (each step's ring filling over its
  estimate, the plan's ring the whole of it, a minimized bar); `AgentProgressLoadingText(text:)` the working label's shimmer;
  `AgentThinking(label:variant:…)` the line that says what the agent is doing (the dot grid's wave or spin, or the stars, the
  shimmering label, the timer), and once done how long it thought, its reasoning folded under it. Ported from the original
  kit's components with their numbers ([AgentTurn](docs/agent-turn.mdx)).
- `Icon(.sparkle)`: a 4-point sparkle, Oxy's own drawing (`AgentThinking`'s stars).
- BloomUI's `ChartCards`: `LineChartCard` (one series as a line over its fill, a period switcher of `LineRange`s, a headline that
  follows the hovered point, `pointTitle`, `format`, `formatAxisValue`, `shape`, `hue`, and `stats` under it) and `ChartStatTiles`
  (`ChartStatTile(label:value:hue:)`, three to a row from the small window up and two below it, the last row's tiles sharing its
  width), with their scale's functions (`lineChartTicks`, `lineChartYLabels`, `lineChartMonthTitle`, `chartStatTileRows`…).
- BloomUI's `AgentLog` (`import AgentLog`): `TaskList` (an agent's tasks, each header over the steps and chips that land under it,
  collapsing `.each` or `.all`) and `WebSearch` (its queries and visits under an optional heading, each step's sources behind a
  toggle of their icons, then their links), beside a tree guide, driven by `revealed` from real events or pacing themselves. On the
  web and Android from one source, as Gemies' chat draws them.
- `m$toastHost(node)`, what `.toastHost()` is on the DOM: the view hosts the toasts while its screen is in front (`screenActive`) and
  can be reached (not `inert` behind a modal). The one region moves into the host that came in front last: a box of no height at the start
  of its bottom toolbar (`.bl-toast-slot`, the stack hanging up from it and taking no room, 16px above the bar's controls), else sticky at
  its foot; back to the end of the body (the app's root, unchanged) when no host is in front.
- `@oxy.so/bloom-language/dom/worker`: the two sides of a module that runs in a worker (`workerModule`, `serveWorkerModule`), which
  the builds of a `@worker extern module` use. A call in flight keeps Bun's process alive; a worker that fails rejects the calls in
  flight and the next call starts a new one. In `bloom test` (Bun, no IndexedDB) a worker's vault records are the test's.
- `@oxy.so/bloom-language/dom/secret-vault`: `SecretVault`'s web store, now in the runtime (the standard library's `secret-vault.ts`
  re-exports it, unchanged), so a worker's module opens the app's vaults there and a key it unwraps stays in the worker.

## 3.6.0

### Compatibility

- The spec's `AgentCreator`, `AgentCreatorField`, `AgentCreatorSection` and `SelectedAgentPreview` nodes are gone: no renderer drew
  them (the DOM stopped at B0960, Compose and SwiftUI had none). They are BloomUI's now, `import AgentCreator` and
  `import AgentTeam`, drawn on every platform.

### Added

- `.whatsapp` and `.telegram`: WhatsApp's and Telegram's logos as glyphs of the set (Remix Icon 4.5.0's, Apache-2.0), outline
  and filled (`.whatsappFill`, `.telegramFill`), in one ink like every glyph: the brand mark beside an account or connector of
  that service (Gemies' connected accounts). `SocialButton`'s coloured marks are unchanged.
- `m$audioLanguage` (`Video(…).audioLanguage(…)`) and the web player's Audio menu for an HLS stream with two or more audio renditions:
  through hls.js, and through the element's own `audioTracks` where the browser plays HLS itself and lists them (Safari). Chrome's own
  HLS player (desktop and Android) lists none: a playlist whose master lists two or more alternate audio renditions is read once and
  played by hls.js from where it was; one with a single audio track, or one that cannot be read, stays with the browser as before. The reader's choice is kept in
  `localStorage` (`bloom.video.audio`, by language) with every read and write guarded, so the player works with storage blocked.
- hls.js 1.7.4 is vendored as its full build (`vendor/hls.min.js`, `dist/hls.min.mjs` byte for byte) instead of the light one, which leaves
  out alternate audio (its audio controllers are empty stubs): the lazy chunk, fetched only where the browser has no HLS of its own, is
  about 220 KB larger. Its subtitle and caption controllers are turned off (`enableWebVTT`, `enableIMSC1`, `enableCEA708Captions`), so the
  Captions menu and the side-loaded `.captions([…])` behave as before.
- `startServiceWorker`, `serviceWorkerRegistration`, `observeWebPushOpens`, `observeWebPushSubscriptions` and `webPushKey`: the
  page's side of Bloom's service worker for an app with Web Push (`config.vapidPublicKey`). The build's entry registers the worker
  at the app's base; a tapped notification moves the window to its route and reaches `Notifications.onOpen`, one tapped before
  anything observed waiting for the first observer. Nothing runs in an app without the key.

## 3.5.0

### Added

- `.mediaCardHover()`: a media card's hover, as YouTube's on the desktop ([interaction states](../docs/interaction-states.mdx#a-media-card)).
  Under a mouse, a soft fill in the theme's `muted` appears behind the whole card (its picture, title and lines). It bleeds 8 past
  the card's box on every side as the card's own outline, so nothing in the card moves. Its corner is the card's plus the bleed
  (concentric), and it fades on the `fade` motion. The picture is never tinted, and a `MediaCard`'s preview still plays under the
  pointer. A finger hovers nothing and the keyboard's ring wins. The web only: Android and SwiftUI compile it and draw none.

### Changed

- The framework's own accessible names and labels follow the interface language instead of being English literals: a text
  field's "Show password", "Hide password" and "Clear search query", a search's "Search" and "Close", a toast's "Close" and
  "Notifications", a code block's "Copy" and "Copied", a task's "Done" and "To do", a breadcrumb's "Breadcrumb" and "Show more",
  a menu's "Menu", a skeleton's "Loading", a chip's "Remove", a dialog's "Dismiss dialog", the "Resize panels" separator, a
  chat's "Typing", "Photo" and "Album of N photos", a deck's "Reorder", an avatar group's "N more", and the sidebar's
  "Sidebar", "Collapse sidebar", "Expand sidebar", "Close sidebar", "Mode", "Switch to X" and "X menu" and the drawer's
  "Close menu". Android's and SwiftUI's own defaults ("Clear search query", "Show password", "Close media viewer", "Loading"…)
  say the same words. A label the app gives (`.label(…)`, `SidebarMessages`) still wins.
- `CommonString` gains 28 words and `String.common(_:args:)` takes the `{name}`s of a word that has them (`.switchTo`'s `{label}`);
  `runtime/assets/strings.json` has them in all fifteen languages. The web runtime's generated `TEXT_FIELD_WORDS` and
  `COMMON_WORDS` English tables are gone: `bloomWord` reads the catalogs.

## 3.4.0

### Added

- `SidebarMenuButton(state:label:)`: the round button a root screen leads its top toolbar with in a narrow window, opening
  the sidebar's drawer; not drawn from `md`, where the sidebar is on screen. `SidebarState` gains `open`, `show()` and
  `hide()` for the drawer, which the shell's `.navOpen` binds. Apps no longer keep their own menu button and drawer state.
- `ThreadBubble`: only `mine`, `continues` and `content` are required. The quote, the reactions, the actions, the
  selection and the presses default to none, so a thread that has no quote or selection (AlloSDK's chats) passes nothing for
  them. Callers that pass every argument draw the same.

### Fixed

- Web dialogs move between narrow and wide steps in one transition. The fields
  and toolbars follow the available space, including when the next step needs
  to scroll or the person goes back before the movement finishes.

## 3.3.0

### Breaking

- Android: the runtime's chrome takes no `replacesBottomBar` any more. A screen's own bar (`.bottomToolbar(view, options)`) always
  takes the tabs' place; `{ tabs: true }` keeps the tabs under it (a chat's composer over the tab bar). The language's
  `.replacesBottomBar(…)` still compiles, deprecated: the compiler lowers it onto those forms.

### Added

- BloomUI's [ActionTiles](../docs/action-tiles.mdx): `ActionTile` (the one Button, round and on the toolbar's glass, with its name
  under it), `PersonTile` (a picture over a name and a muted detail, one press target) and `TileRow` (scrolling sideways or
  sharing its width): a share sheet's actions and people, a home's actions under its balance.
- `BottomBar(…).onSearch(action, label)`: search beside the tabs, the one Button, round, on the toolbar's glass in the neutral tone,
  as tall as the capsule and folding with it (it stays while the capsule folds), on the web, Android and SwiftUI.
- `BottomBar(…).accessory { … }`: a view on its own capsule of the toolbar's glass above the tabs, the bar's width (a mini player),
  on the web, Android and SwiftUI.
- BloomUI's `MiniPlayer` ([MediaParts](../docs/media-parts.mdx)): what is playing as the row a bottom bar's accessory holds
  (artwork, title and subtitle that open the player, play or pause and next on the one Button).
- A bar that holds a full-screen route steps aside with the bottom toolbar, on the web, Android and SwiftUI: a screen's own bar
  (an app's foot bar) while a view inside it declares `.bottomToolbar(.hidden)`, and a shell's footer (`scope: "panel"`, BloomUI's
  `AppShell` footer) while the screen in front declares `.hidden` or a full-screen presentation is up. An app needs no list of
  full-screen routes for its footer. A bar never steps aside for its own screen's `.hidden`: a compose screen that declares
  `.bottomToolbar(.hidden)` beside its Publish row keeps the row, in whatever order the two are written (the DOM's and SwiftUI's
  compilers apply a chain's own modes outside its own bar). `docs/toolbar-contract.md` §10.
- `.safeAreaPadding(.bottom, .content)` adds nothing at the page's foot while the app's bottom toolbar holds it (`.tabs`, `.docked`, a
  field: the page already ends at the bar's top edge, over the device's safe area), so a reel's caption is never padded twice; while
  the toolbar holds none (`.hidden`, a screen's own bar in the tabs' place) it is the device's inset, as before. The web reads it from
  `--bl-content-foot` (0 while the bar takes room), SwiftUI from `\.bloomBottomToolbarHoldsFoot`; Android's content safe area is the
  larger of the device's and the toolbar's room, under which its page runs.
- `.bottomToolbar(.docked)` in place of `.overlay` (never released), on the web, Android and SwiftUI: the tabs as in `.tabs`, on the
  bar's glass, that never fold while the screen is in front, and the page is exactly the room above the resting bar, so a reel's video
  stands above the bar, never under it, and its page never changes size as it scrolls (Instagram's Reels, not opaque). `.overlay`, its
  full-bleed page and its resting-room machinery (`--bl-bottom-bar-rest`, `\.bloomBottomToolbarContentFoot`, Android's `overlayRest`)
  are gone. `docs/toolbar-contract.md` §10.
- `.stepsAsideForFullScreen()`: a shell's own layer over the page steps aside with the bottom toolbar while the screen in front
  declares `.hidden` or a full-screen presentation is up, on the web, Android and SwiftUI. BloomUI's `AppShell` corner ("Scan to get the
  app") takes it, so an app keeps no list of full-screen routes for it.
- Android: `.bottomToolbar(mode)` (`.tabs`, `.docked`, `.search(…)`, `.reply(…)`, `.hidden`). The stack owns one toolbar
  (`FloatingBottomBar`, drawn over every layer of the stack and never mounted again) and morphs it to the mode of the screen in front:
  the island's width, height and corners move together and its faces crossfade on the bar's motion (250 ms), at once under reduced
  motion. The reply composer is a 48 pill 8 in from the window's sides and 22 above the gesture area, with the reader's avatar, the
  actions and Expand; focused, it rides 12 above the keyboard; with words, Send comes in the companion slot; more lines grow it upward to
  four, with corners at 24. Back with no words puts it back at rest. Search is a focused field, and its companion is close. A screen
  pushed over the stack's base that says nothing hides the toolbar.
- Android: `LocalBottomToolbarInset`, the toolbar's live inset (folding, morphing and hiding included). A tab page's foot follows it in the
  same frame; under `.docked` the tabs never fold while the screen is in front, so a reel's page is the room above them
  and never changes size.
- Android: a full-screen presentation (`Gallery`, a `BottomSheet` sized `.fullScreen` such as the stories viewer, a video in full screen)
  hides the toolbar while it is up and gives it back as it closes. The stories viewer's window is transparent, so the app's tabs and FAB
  showed through it.
- Android: the tabs' companion slot is one: the app's FAB (`action:`), else its search (`.onSearch`). `BottomBar` is the same toolbar, its
  accessory docked above the island in every mode but `.hidden`.
- The DOM's bottom toolbar is one toolbar for the app that morphs between the modes the screen in front asks for
  (`.bottomToolbar(mode)`: `.tabs`, `.docked`, `.search(…)`, `.reply(…)`, `.hidden`), never mounted again: the stack's tab bar
  and a `BottomBar` the app draws itself follow the same channel (`frontToolbarMode`). Its island's width, height and corners move on
  the bar's motion while each mode's content crossfades in one cell; the companion slot beside it holds the tabs' search or FAB,
  the reply's Send (with words) or the search's close. The reply composer is a 48 pill (the reader's avatar, the actions, Expand),
  focused it rides the keyboard 12 above it and grows to 4 lines. A `Gallery` and a `BottomSheet` sized `.fullScreen` hide the
  toolbar while they are up. The room the toolbar takes is published live as `--bl-bottom-bar-inset` (0 under `.hidden`; under
  `.docked` the tabs never fold, so a reel's page is the room above them), which a paging list's pages and a composer over the tabs stand on; it replaces `--bl-bottom-bar`.
- The DOM's `Button` takes `.popOnActivate()`: its label's glyph pops (`.bl-button-pop`, the shared `bl-pop` keyframes on
  `--motion-pop`) when a press turns `.selected` on; never for a state that arrives with no press, nor under
  `prefers-reduced-motion`; turned off, it is at rest.
- `Dialog(…).illustration(view)`: the art above the title, centred, 16 above it, on the web, Android and SwiftUI.
- `dialogActionColor` `secondary`: a dialog button on the toolbar's glass in the neutral tone (another way out beside Cancel and a
  destructive action), on the web, Android and SwiftUI.
- BloomUI's [AvatarParts](../docs/avatar-parts.mdx): `BadgedAvatar` (a picture with a second one at its corner, ringed by the page)
  and `AvatarHandoff` (two pictures with a chevron between them), a dialog's art.
- BloomUI's [EntitySheet](../docs/entity-sheet.mdx): a place's (or any entity's) detail as one piece: full-bleed paged pictures with
  page dots and a close on the toolbar's glass, its name, a row of action chips (the primary filled), and its facts as rows, one
  opening to more lines (the week's hours).
- `withExclusiveLock(name) { … }` (Concurrency): runs work while the app holds a named lock alone, across every tab and window
  of a web origin (the browser's Web Locks) and across the app's process on Android, so state that an origin's tabs share
  (a chat device's keys and their state) has one writer at a time.
- `AppShell(floatingMediaDock: true)` gives a kept player one place in the wide shell across screens with and without a context column.
- BloomUI's `GetTheApp` module: `GetTheAppQR`, "Scan to get the app" in the shell's corner of a wide web page (a card with the QR of the
  app's smart link; a press opens it large in a dialog; nothing on the native apps), with `getTheAppSize` and `getTheAppRoom`.
- `AppShell(corner:cornerRoom:)`: a view held at the window's bottom-trailing corner over the page in every layout, in flow (a layer of
  the shell's cell, sticky at its foot), with room kept under the context column.
- `QRCodeView(style: .dots, fill:)`: round dots and rounded finders in the theme's text colour on the surface the code is on, with a
  one-module quiet zone; `.plate` (black on white) stays the default.
- The scale tokens `'93'` and `'107'`.
- `GroupedSection(…).footerAction(label, action)`: the card's last row ("See all"), set apart as a row is, the one Button plain and
  neutral, centred across it at a row's height, on the web, Android and SwiftUI.
- BloomUI's [HeroFigure](../docs/hero-figure.mdx): a home's hero (one figure large and centred, its caption, one action on the glass)
  over a gradient from the theme's primary into the page; its page shows the home built from BloomUI's shared pieces.
- `HTML` in the standard library: `sanitizeHTML(_:policy:)` reads HTML from a stranger (a mail's body) the same on every platform and
  makes it a `SafeHTML` (an allowlist of elements and attributes; scripts, handlers, forms, frames and foreign content gone; links only
  http(s), mailto, tel or `#`; every remote picture through the policy's image proxy; stylesheets that could run or load something
  unrouted dropped), and `HTMLContent(content:label:)` draws it in the theme: in a shadow root built node by node on the web, in a
  `WebView` with JavaScript off that loads only the routed pictures on Android. Held to XSS and tracking vectors
  (`compiler/crates/bloomc/tests/html-package`).
- `IllustrationRole.primary`: an illustration's colour can blend towards the theme's `primary`, so a brand's mark is drawn in the
  theme's own colour (Oxy's mark and wordmark, which the original sign-in pages draw in the theme's primary, not its vivid). The web
  paints it from `--primary`, Android from the host's or the palette's `primary`, SwiftUI from the palette's.
- `.imageSeed(url)`: a view's colour is the one Bloom's engine finds in a picture (an avatar, a banner, a post's media), its best seed, from
  which the whole theme is made as from any seed colour; the same API on the web, Android and iOS, held to the same goldens. The page keeps
  a picture's seed by its address, so the next load draws it on its first frame. `@oxy.so/bloom-language/paint-engine` exports
  `seedsFromImagePixels`, `seedsFromRgbBytes` and `seedHexFromImagePixels`, so a server can seed a colour from an uploaded picture.
- `.inbosh`: Inbosh's mark (the flower with the envelope), an Oxy drawing in the theme's ink like `.mention`, for the app's
  sidebar and its home page.
- [Interaction states](../docs/interaction-states.mdx): every pressable surface (a view with `.onPress`, a `ListItem`, a
  `GroupedSectionItem`, a `Card`, the view in a `.link(href)` or a `NavigationLink`, a tab, a sidebar row, a `.hoverHighlight()`
  stack) takes one look by itself: the theme's wash under a pointer (`spec.glass.wash`), a stronger one while pressed
  (`spec.glass.washPressed`, 12%), in its own corner and never a shadow, eased on the `fade` and `press` motions, and the keyboard's
  focus ring. A control inside a row (its Follow button, its ⋯) shows its own state and the row stays as it is. The web draws it in
  CSS alone, Android as the press's indication, SwiftUI as the press's button style and an iPad pointer's hover. Mention's "Who to
  follow", trends and FairCoin rows, its sidebar and its posts had no hover on the web.
- `.interactionStates(false)`: the one way to take the hover and press layer away from a view that draws its own (a media tile that
  previews itself); the focus ring stays.
- `KeyValueStore.onExternalChange(key) { value in … }`: told the value at `key` each time another tab of the same web origin writes it
  (the browser's `storage` event; `none` when it is removed, and a `clear()` elsewhere is told as the value now there); returns the call
  that stops it. A tab keeps what it read when it was opened, so state made from a store follows the tab that changed it instead of
  writing its old copy back over the change. Android and iOS run one process whose writes are its own: nothing is told there.
- Glyphs for a mail client (Inbosh's port to Bloom), from Material Symbols: `.inbox` (the inbox tray), `.mailOpen` (an opened
  envelope: mark as read), `.mailCheck` (an envelope with a check), and the editor's `.formatClear`, `.listOrdered`,
  `.strikethrough` and `.underline`.
- BloomUI `Mail`'s `MailMessage`: one message of a mail conversation, collapsed to one line or open with its addresses, body slot,
  what the app trimmed off it behind a toggle, attachments and Reply, Reply all and Forward, ported from the kit's `MailMessage`.
  Inbosh's conversation draws it.
- BloomUI's `Mail` module (`import Mail`) with `MailRow`, an inbox's row ported from the kit's `ListItem` mail recipe: the sender's
  picture, the sender over the subject and its snippet, the time over the paperclip, the conversation's count and the star; unread mail
  semibold, label chips with a `+n` chip, the whole row read as one sentence (`mailRowName`), and room for the app's own lines
  (`footer`) and attachments. Inbosh's mail list draws it.
- BloomUI's `MediaDockMiniPlayer` (AppShell, [MediaParts](../docs/media-parts.mdx)): the shell's media dock on a compact window as
  the bottom bar's accessory, a `MiniPlayer` of what the dock keeps, play and pause on its player, a press opening its page; it
  gives the dock its room below 768, so a video an app lets go on keeps playing there with no app glue.
- BloomUI's `PageDots` ([Carousel](../docs/carousel.mdx#pagedots)): where a pager or a carousel is, one dot per page, the page in front a
  pill, a window of `max` dots with smaller dots at a cut edge, on the theme's ink or white over a picture; one source for the web,
  Android and SwiftUI.
- The web: a screen's `.bottomToolbar(.reply(…))` now stands at the main panel's foot where BloomUI's `AppShell` draws no bar (from `md`
  in the compact page, from `lg` beside the columns, or an app that gives it no `bar`). Before, the mode was declared and the app's bar
  followed it, but that bar is the compact width's, so on a tablet or a computer the reply had nowhere to appear (Mention's post page).
  The shell draws it (`PanelReply`) above the panel's action and footer, only while the screen in front declares `.reply`; in every
  other mode it is none and takes no room. Android's stack draws its one toolbar at every width and is unchanged.
- `BottomBar(…).inPanel()`: the bar at the foot of a panel whose shell draws no bar. It reads the same channel as the app's bar and draws
  only `.reply` (the same pill, avatar, Expand and Send); every other mode is none and out of the layout, and it publishes no page inset
  (`--bl-bottom-bar-inset` stays the app's bar's). The docked chat shell's rule that hides the compact tab bar from 768 leaves it.
  `docs/toolbar-contract.md` §10.
- On the web, `.expandedPanel(.main)` gives a screen its row or a double-width Deck column until the user navigates back. The row and its neighbours resize together with each frame and respect reduced motion.
  `DeckPlaceholder(state:)` keeps the leading card in place while a deferred Deck loads.
  Lazy views receiving a color palette keep their full height, and tabs center within their strip without scrolling the entire page.
- A sheet declared with `related: true` can share a column with its opener. Changing the selection leaves the address alone, and resizing keeps the same detail and draft.
- Use `beside: true` to share the opener’s width when both panels fit. A narrow host presents the same content as a bottom sheet.
- BloomUI's `ReplyActions` ([Conversation](../docs/conversation.mdx)): the row under a reply (copy, read aloud, the two votes, regenerate,
  share, the app's own rows behind "more"), each the one Button, round and plain; an action the caller leaves out is not drawn.
- `watchScreenFocus(fn, initial)`: the focus of the screen the current view is drawn in, watched until the returned end, for
  what a view builds that is no effect of its own (a keyed query's `refetchOnScreenFocus`). `$screenFocus(fn, false)` is
  `.onScreenFocus(initial: false)`: the first focus skipped, the body each time the screen is in front again.
- BloomUI's [ShareSheet](../docs/share-sheet.mdx): an in-app share sheet's content (what is shared, the people to send it to, the
  app's own destinations, the actions on it), with the system's share sheet as its last destination; the host presents it.
- BloomUI's `Sidebar(contentAlignment: .top)` pins the logo above the controls. When collapsed,
  the navigation rows, mode toggle and expand control share a square centred over the larger
  primary action. `SidebarAction(glyph:)` sizes the icon with its button. `SidebarAction(colors:)` sets the action's fill and foreground in both sizes.
- The DOM runtime's `space` table has the spacing scale's new step, `4xlPlus` (48).
- A plan in `SubscriptionPlans` can supply `heroTitle: View?` for a brand mark.
  The amount becomes the focal point with its period on a separate line.
  The heading keeps the product and plan names for screen readers.
- A text field's `.font(…)` sets the words typed in it and its placeholder (`--bl-tf-text-size` over the size's own 14, the face of
  `.font(.mono)`), and `.textAlign(…)` lines them up, centred or at the end between equal insets.

### Changed

- Reply and navigation move together. The tab rail yields space to its action on small screens. Toolbars coordinate control size, spacing, gradient and pinned content. Nested surfaces keep their depth through local palette changes.
- Menus grow from their control or joined group. Dialogs resize between steps. A sidebar's selection moves between destinations, and its drawer follows the rounded page. Deck columns keep their width during reordering.
- Horizontal attachment strips preserve video proportions and indicate when their contents can be dragged.
- Auto-sized sheets settle after a shorter step. Local sheets and related panels follow their opener’s palette. Explicit plain and filled row groups use the same palette roles on web and Android.
- Automatic toolbar gradients keep their length as the screen scrolls. The app bar follows the active screen's theme. A short page keeps its resting header even when the viewport is taller than the content.
- An `Avatar` with no picture and no name draws Bloom's person glyph (`GlyphPerson`, 0.6 of the disc, in the muted ink on the
  disc's fill) on the web, where it was an empty disc. The rule is one on every platform: the picture, else the initials disc,
  else the glyph. An `AvatarGroup` member with neither draws the same glyph.
- The web and Android: a screen pushed over a tab's page that declares no bottom toolbar mode keeps the tabs (`.tabs`), as a post's
  detail or a profile keeps the tab bar on Instagram and X; it was `.hidden`. A full-screen or immersive route now says so itself:
  `.bottomToolbar(.hidden)` (a camera, a composer, a story's viewer); a reel declares
  `.docked`. A screen's own bar
  (`.bottomToolbar(view)`) still takes the tabs' place, a sheet of the stack and a full-screen presentation still hide the toolbar
  (on the web too, where a `sheets:` route is a screen of the stack), and SwiftUI already kept the tabs. Apps (Mention, Gemies) declare
  `.bottomToolbar(.hidden)` on their immersive routes. `docs/toolbar-contract.md` §10.
- The web and Android: the bottom toolbar's own words (Close, Send, Expand, and its search's name when the app gives none) are Bloom's
  (`bloom.close`, `bloom.send`, `bloom.expand`, `bloom.search`), read from the app's catalogs in the reader's language as
  `String.common` reads them, English where no catalog has them; they were English literals.
- [Interaction states](../docs/interaction-states.mdx) come from a surface's role, as the original React Mention and its kit drew
  them, no longer from `.onPress` alone: a `ListItem` with a press, a sidebar row, a settings dialog's side row, a `TableRow` with a
  press, a plain `Button`, an engagement action, a composer's suggestion and a `.hoverHighlight()` stack keep their hover and press;
  a view with only `.onPress` (the sidebar's logo, a story in the stories row, a profile's counts and highlights, an avatar, an image,
  a media tile, a card), a plain `Button` that holds a picture (an `Image`, an `Avatar`, a `Video`), a view in a `.link(href)`, a
  `GroupedSectionItem` and a tab take none. Every pressable keeps the keyboard's
  focus ring. `.interactionStates(true)` is a custom row's opt-in; `.interactionStates(false)` still takes a role's layer away.
  A `NavigationLink` scales and fades a little while pressed again. `SidebarRail` and `TreeSection` no longer opt out.
- A `ListItem`'s press, a `DataTable` row's hover and press, a `NavigationLink`'s press and BloomUI's sidebar and settings rows are
  the shared interaction states: the wash in place of the selected fill (a list row), the muted fill (a table row), a scale and a
  fade (a link) and the popover fill (a sidebar row). A `SidebarRail` item's hover is still its indicator's, and a `TreeSection` row's
  its whole line's.
- `.menu` (Mention's menu button) draws Threads' two bars again, in Meta's family; `.menuLine` keeps Remix's three bars, and
  `.settings`, `.settings3`, `.settings4` and `.settings6` draw Remix Icon 4.5.0's gears again (Apache-2.0): the glyphs Oxy's apps
  drew before the set moved. Meta's gear is `.gear`.
- Like and Activity draw Threads' heart (outline, and filled when on or selected) and Reply Threads' bubble, in Meta's family
  (`runtime/icons/oxy-meta/NOTICE`); search, send and the fediverse are Remix Icon 4.5.0's again (Apache-2.0,
  `runtime/icons/remix/LICENSE`). Share and Chat draw Meta's paper plane, repost its reshare, compose its pencil, the camera,
  Watch the TV and the repost mark its reshare. Meta's comment bubble is `.comment`, its search `.magnifyingGlass`.
- Compose (`.quillPen`, Mention's New Post) draws Remix Icon 4.5.0's quill again (Apache-2.0).
- Bloom's icon set draws Meta's icons (from the Instagram app, used with Meta's permission: `runtime/icons/oxy-meta/NOTICE`)
  wherever they have the glyph, and Material Symbols where they do not: the home, search, heart, reply, repost, save, share
  arrows, chevrons, settings, lock, camera, Clips and the rest of the 105 imported drawings, each reduced to one path
  on the 24-unit grid and scaled to the set's live area by `runtime/icons/import_svg.py`. Every name apps write draws as before
  by name; new names draw the family's glyphs Bloom had none for (`.direct`, `.directClip`, `.groupStory`, `.clipsSeries`,
  `.userTag`, `.repostCheck`, …, docs/icons.mdx). Instagram's logos are not in the set, at Meta's request.
- A name's outline and filled form may come from two sources (`reply oxy-meta:commentprism,material:chat_bubble`), and a
  drawing in one form only stands for both; the checker pairs each glyph with its filled form from the set's own table
  (`icons::FILLS`).
- `.more` (a post's menu) and `.verified` draw Remix Icon 4.5.0's glyphs again (Apache-2.0), and `.mediaAttachment` (the
  composer's media) Threads' media icon, in Meta's family: the glyphs Mention drew before the set moved. Watch's and TV's filled
  form is Meta's clip-features glyph (`.clipFeatures`; the family has no outline of it). New names: `.clipsSeries` (Meta's clip series),
  `.dotsHorizontal`, `.carousel` and `.sealCheck` (Meta's dots, carousel and verified seal).
- Meta's family is drawn wherever Mention's concept matches one of its glyphs: emoji and stickers its reaction-add, report its
  report, a schedule its dotted clock, communities its users, a horizontal video Watch's clip-features as its filled form, a live
  room's selected radio its radio circle, live its live, share and forward its paper plane, edit its pencil and drafts its document.
  Its Reels glyphs are named Clips (`.clipsSeries`, `.clipGallery`, `.clipFeatures`, `.directClip`), Mention's word.
- `.sendPlane` (send: the composer, a message, a story reply) draws Meta's Direct paper plane, outline and filled, the glyph of
  Mention's Chat; `.chat3` is now another name for it, so send and Chat cannot draw two planes.
- SubscriptionPlans rolls the price digits when the billing period changes. The amount keeps its currency and locale, and updates immediately with Reduce Motion.
- Under touch, a tap on a video's picture (`.controls(.automatic)`) shows the controls, or hides them when they show, as every phone
  player does; it no longer plays or pauses (the play island does). A mouse's click still plays or pauses, and a double tap on a side
  third still skips ten seconds.

### Documented

- BloomUI's `MediaParts` has a page (`docs/media-parts.mdx`): `MediaCard`, the one media tile, and the shelf, the duration badge,
  the resume bar, the mute button, one player per video, the heart burst, the camera's shutter and the times a text names.
- The Swift runtime's `AccountScope`, `QueryCache` and `Mutation` are in the stores page, the native runtime's table and iOS's status,
  and ADR 0016 says why a public async function of the main actor is written `@MainActor` and how an `Int` passed
  for a `Double` is converted.
- The docs site publishes every page the index links: the index itself, BloomGO, the spacing scale, Stories, the sidebar's tree,
  releasing and MediaParts were missing from `docsInclude`.
- CI's `Docs follow the public API` (`scripts/check-docs.mjs`): a change to a public declaration of the standard library or BloomUI,
  to the spec or to `bloom.json`'s keys changes `docs/` too, or says it needs none (the label `no-docs-needed`, or `Docs: none (why)`
  in the pull request's description); and every `docs/` page is in `docsInclude`.
- The toolchain's `bloom.json` table lists every key of `web`: `notFound`, `security` (its sources, `sensitive`, `webAssembly`,
  `trustedTypes`, `embeds` and `routes` with `appSources`) and `pages`, beside `documents` and `redirects`.
- The spec's first example is written in today's Bloom (it was 0.x: `pub view`, `fn`, `match`, `${}`, react-i18next) and checks
  clean on the web, Android and iOS; `Deferred` is said as the DOM, Android and iOS draw it (no React; its modifiers on every
  runtime; `Deferred(after:)` not on the DOM yet), and `String(localized:locale:)` is shown in the locale it gives.
- The modifiers and tokens references no longer claim a generator; the index links MediaParts, whose page gains `MediaCard`'s
  `preview`.
- Every modifier's `Signature:` line in the modifiers reference is Bloom (`.corner(_ value: Corner, _ side: CornerSide? = none)`),
  no longer the deleted TypeScript package's types, and written from the spec by `compiler/scripts/generate-modifier-signatures.mjs`:
  the spec gives each parameter's place, whether it may be left out and the type of each token set and object, and
  `compiler/spec/modifier-signatures.json` the names (and the Bloom type of what the spec leaves untyped). Its `--check` runs in CI
  (`scripts/check-generated.mjs`) and fails when the spec, the names file and the page disagree; the page's modifier count is the
  spec's (771, not 743).
- The nodes reference no longer claims a generator (it went with the TypeScript package, #1731): it is written by hand beside the
  spec, and `doc-links.test.cjs` holds a heading for every node. The 416 "Imported from `@oxy.so/bloom-language/<family>`" lines and
  the index's import column are gone: a node is part of the language and a `.bloom` file writes it with no import.
- [The UI patterns audit](../docs/ui-patterns-audit-2026-12.md): a glass confirmation dialog, a share sheet, sidebar sections,
  group chat, a selection toolbar, result and place cards, a glass tab bar with a mini player and a dashboard, each against the
  BloomUI component that draws it (exists, partial or missing), and the order the missing pieces are built in.

### Fixed

- BloomUI's `AppShell(presentation: .flat)` draws its compact page (below `lg`, the reveal drawer's page) on the window's own colour, as its
  columns from `lg` are, not in the card's: `AiChatShell` takes `plain: true` for a page that is no card (the DOM's `.bl-chat-shell[data-plain]`,
  Android's background in both schemes). A phone's page in accounts was lighter than the original's.
- On the web an empty accessory row (a `BottomBar` with no `.accessory`) takes no room again: the dock's accessory rule outweighed
  `.bl-bottom-accessory:empty`, so the empty row took a whole line's basis and squeezed the tab island to nothing (Mention's phone bar in
  production showed two tabs cut off at the window's edge).
- A web dialog presented from the bottom now keeps its controls above the on-screen keyboard when the viewport shrinks or pans.
- The web and Android: a screen's bottom toolbar declarations merge, as SwiftUI's already did. A screen inside an app's foot bar
  (`.bottomToolbar(AppFoot, { tabs: … })` around every screen) keeps the mode it declares (`.reply(…)`, `.docked`, `.hidden`): on
  Android the foot bar's chrome composed again (a sign-in change) took it away, and on the web the foot bar's declaration replaced it.
  A bar of the screen's own still takes the tabs' place under `.tabs` and `.docked`, unless every such bar keeps them.
- The shell's media dock keeps playing as a feed video autoplays into view: a video started by `.autoplay()` is a preview, silent beside
  a kept player playing with its sound and never superseding it. It took the sound and the dock closed (`MediaDock.superseded`) the
  moment a feed video came on screen. Only a video the reader or the app starts (`play()`, the controls) takes the sound, and the dock
  with it.
- `.onDoubleTap` beside a `.onPress` is one gesture everywhere, and a double tap never also presses. The web counts the taps
  on its own 300 ms window instead of `click`'s `detail` (which follows the system's double-click time, so a second click after
  the window ran the press and then the double tap, and a phone's browser that counts no taps never double tapped); a click
  from the keyboard presses at once, and the second press of a double click selects no text. iOS gives the double tap
  precedence over the single tap (`TapGesture(count: 2)` before `TapGesture()`), where both ran.
- The web's focus ring is the keyboard's alone: the page is marked `data-bl-input="pointer"` on a tap or a click and `keyboard` on a key
  (`input-modality.ts`), and no view is ringed after a pointer, whatever the browser decided (an `SVGIcon` with a press, such as
  Mention's Home mark, showed a square ring after a tap); a text field keeps its own. A pressable paints no tap highlight of the
  browser's, and a ring the browser draws for focus alone (`:focus` with no `:focus-visible`: Chrome's `outline: auto` on a focused
  SVG) is none. The ring is an outline, which follows the view's corners.
- The media viewer (`Gallery`) is opaque and has a Close control, on the web, Android and SwiftUI. Its `overlay` backdrop was every
  overlay's see-through scrim (the page's text read through it); it is now the media's canvas (`--media-canvas`, `MediaTokens.canvas`,
  `GlassTokens.mediaCanvas`), and the `page` style keeps the theme's background. Its top row holds Close at its start (it closes as a tap,
  a drag, Escape or Back does) and Share at its end.
- A web `ButtonGroup` takes the surrounding `.controlSize` alongside individual buttons.
  The group's `.size` takes precedence and now supports the full control scale through `.xl`.
- [Interaction states](../docs/interaction-states.mdx), measured on Mention's web against the original: a surface's hover is in its own
  tone, as the original kit drew it (a `ListItem` its selected fill, a sidebar row the popover, a plain `Button` and an engagement action
  their colour at 13%: a like turns red), the wash elsewhere. A tab (`.role(.tab)`, `TabItem`, the bottom bar's), a picture (an avatar,
  whose square box showed square corners around its disc) and a `.pressFade` view (`TouchableOpacity`: the fade is its feedback, the
  original's trend rows) take no layer; a post no longer lights under its avatar or its name. Plain buttons and engagement actions had
  no hover at all.
- An engagement action that asks for it (`Action(…).popOnActivate().rollCount()`, a post's like) pops and rolls its count again
  when a press turns it on, wherever its bar is built. `ActionBar`'s `.countFormat` and `.showZeroCounts` drew every count where
  the bar was built, which subscribed the view around the bar to the counts: on mention.org a like built the post's row again,
  and its heart was a new one, born liked, that never popped. The counts are drawn untracked now, so a like no longer builds the
  row again either. An action turned off while it pops (an unlike, or a like the server refused and the write rolled back) stops
  at rest. The pop and the roll play on the motion tokens (`--motion-pop`, `--motion-roll`, from `spec.motion`), and never under
  reduced motion, nor for a change no press made (a liked post's first render, a refetch).
- A video keeps playing when the web's media dock takes it from its page or returns it. The same player keeps its position and honours
  a pause during the move. A feed row that autoplays a new source beside the dock stays silent while the dock plays with sound.
- A control inside a pressable row keeps its press when the press redraws it, on the web: a post's like opened the post. The rule that
  gives a press on a control to the control alone (`inner-press.ts`) walked up from the click's target as the page stood when the row
  heard the click; the browser runs the microtasks after each listener, so by then the like had filled its heart, the glyph the click
  landed on had left the page, and the walk found no control. The click is now resolved on the path the browser dispatched it along
  (`composedPath()`), so like, reply, repost, share and ⋯ never press the row, whatever they draw again under the press.
- `PosterBadge` (and `DurationBadge`) centres its words in its scrim on the web, Android and iOS: its text's box is its capitals'
  (`.textBoxTrim(.cap)`), padded `xs` all round. On the face's own line the words sat off the scrim's middle (the line's room above
  the capitals is not its room below the baseline, and Android adds its font padding), and the scrim's height followed the face.
- A split web build's screen opened for the first time after a load is drawn whole from its first
  frame: the stack waits for the screen's code before it changes screen (the screen in front stays,
  the stack `aria-busy`; at most 4 s, after which it opens the screen and draws it in place as
  before), instead of drawing it empty and filling it in a moment later, its toolbars and content
  jumping in under the transition (every screen's first visit on mention.org). A link's screen is
  also asked for at a press's start (`pointerdown`). `bloom dev web` and builds that split nothing
  are unchanged.
- Web: a screen that left the page before its first frame (its tree unmounted) no longer restores
  its scroll place: the document's scroll is the screen in front's, never a gone screen's.
- `.share`, `.share2` and `.shareForward` draw a share glyph again (Remix Icon 4.5.0's share-2, a box with its arrow out, and
  share-forward), not Meta's paper plane, which is send's (`.sendPlane`, Chat): a post's share, a clip's, a feed's or a list's
  showed the send glyph. A test holds a post's actions and send to a glyph each.
- A view held at the foot (`.sticky(.bottom)`) is over what scrolls past it at the same level as one held at the top, so it is no longer
  drawn under a sticky column beside it (the shell's right rail).
- A bottom bar tab's badge is never clipped. Android's Button no longer clips its label's box to its outline (it cut off a tab's count above
  its glyph, Mention's Activity), SwiftUI's tab cell no longer clips to its label's width, and the web seats the badge in the glyph's own
  cell instead of positioning it over the tab. One placement on every platform (`badgeFrame`, `.bl-glyph-badge`, `GlyphBadgePlacement`):
  the mark's leading round sits 0.07 of the glyph in from its top end corner and a count's pill, as wide as its measured digits, grows
  toward the end. SwiftUI's tab bar now draws `Tab(...).badge(...)` (it drew none) and the system tab bar shows the count.
- A `TextField`'s (and a `SecureField`'s) words typed and placeholder take the `.tracking()` they are given on the web: the browser's own
  rule for a field set its letter spacing back to `normal`, so a code box's `.tracking(.widest)` drew close-set.
- The web's videos pause as the page hides (another tab, the app switched away, the screen off), but one floating in picture in
  picture or set to float as the page hides (`autopictureinpicture`); shown again, none plays with its sound, only a silent
  preview autoplaying on screen, as Android's and iOS's do.
- A paging list's reels beside the front put their first frame on screen before they slide in: a warm player plays muted, unseen by the
  app (no `isPlaying`, no sound, no media session), until the browser presents a frame (`requestVideoFrameCallback`, else `loadeddata`)
  and pauses there. Chrome on Android composites a paused off-screen video only once it is in view, so each reel showed its poster and
  swapped it for the video on screen. The page then plays from the same element, with no new source and no `load()`.
- A video view drawn again in a paging list no longer lets its warm player go twice (its cleanup, then the list's word that it left): the
  second release took the hold of the view drawn in its place, which gave its decoder up and showed its poster again.
- On the web a column's child (a `VStack`'s, a `ZStack`'s, a `Card`'s) is never wider than the column, as on Android: under a start,
  centre or end alignment a child was as wide as its content, and a line that does not wrap (`.lines(1)`, a row holding one) pushed it
  past the column's edge (Mention's suggestion rows beside a video, on Watch and Clips). The line now ends in its ellipsis. A
  component's own `max-width` still wins; an action bar still bleeds past its column.

## 3.2.0

### Breaking

- The brands' logos (`.appleFill`, `.youtubeFill`, `.spotifyFill` and the other Remix logos) and the glyphs no app draws are no
  longer icons of the set: a provider's mark is `SocialButton`'s. The glyph exports are `Glyph<Name>` (`GlyphFavorite`), no longer
  Remix's `Ri<Name>Line`.

### Added

- Glyphs Oxy Accounts draws, each the Material Symbol for the original app's icon: `.laptop`, `.idCard`, `.printer`, `.mailLock`,
  `.password`, `.lockPerson`, `.userHeart`, `.shieldLock`, `.toggle`, `.supervisorAccount`, `.contacts`, `.manageAccounts`,
  `.userEdit`, `.devices`, `.apps`, `.userOff` and `.phoneLock`. Accounts' `.macbook`, `.contactsBook`, `.mailCheck` and `.lock2`
  left the set with the Remix glyphs; these names replace them.
- `Date.formatted(.relativeTime(presentation:unitsStyle:allowedFields:))` (Swift's `allowedFields:`): the app chooses the units a relative
  date is written in, and it is written in the largest of them the distance reaches, in the whole units that have passed, never rounded
  up, as `Intl.RelativeTimeFormat` writes the count a page gives it (`format(-Math.floor(ms / 60000), "minute")`). Fifty minutes ago is
  "50 minutes ago" with `[.minute, .hour, .day]` (Bloom's own steps, without it, say "1 hour ago"); within the smallest unit it is none of
  it ("this minute"). The same text on the web (Intl), Android (ICU, the same Bloom code) and SwiftUI (`Time.swift`).

### Changed

- BloomUI's `ConversationLines` draws the theme's own background behind a conversation; the animated colour field is the app's choice
  (`ambient: true`, `ConversationBackground`). Gemies' chats ask for it; Allo's and Mention's chats keep the plain background.
- BloomUI's `ConversationLines` starts from its newest line, as iMessage does (`.defaultScrollAnchor(.bottom)`): a short thread rests over
  the composer, a long one opens at its end, the end holds while lines arrive, and a reader who scrolled up gets a "new messages" button
  (`newMessagesLabel`) instead of being moved. It no longer scrolls itself to the tail on every change. A `header` stands over the first line
  so the thread stays its screen's root and scroll.
- BloomUI's `conversationToolbar`: the name under the portrait is Bloom's glass `Button` (`ConversationIdentity`), the same control as the
  toolbar's Back (its size, height, corner and surface), and a press on it opens the person or the chat; the line of what they are doing
  ("Typing…") is under it. It was the toolbar's own title capsule.
- BloomUI's `Conversation` spaces and rounds a thread as iMessage and WhatsApp do: one rule for the space above every line
  (`conversationGap`: `2xs` inside a sender's run, `sm` on a change of sender, `lg` around a day's label), runs of one sender a few
  minutes apart at most (`CONVERSATION_RUN_WINDOW`, `ThreadSpeaker.at`), and bubbles tight where they meet their run's neighbours
  (`conversationRunSide`, `ThreadBubble`'s `endsRun` and `afterSeparator`).
- Bloom's icon set is Material Symbols (Outlined, weight 400; Apache-2.0) and Oxy's own marks, from one source folder,
  `runtime/icons`, which `runtime/icons/generate.py` writes for the web, Android and SwiftUI (docs/icons.mdx). Every name apps write
  draws as before by name, now with the set's outline and filled forms; Mention's engagement glyphs (like, reply, repost, share,
  bookmark, the menu, media and GIF) are Material's, no longer copies of other companies' icons. Oxy's own marks are new or redrawn:
  `.verified`, `.fediverse`, `.clips`, `.watch`, `.mention`, beside `.faircoin` and `.liveRoom`.
- Every glyph fills by the nonzero rule on every platform (the web and SwiftUI filled even-odd, Android nonzero).
- `Icon(…).label("…")` on the web names the glyph as an image; without it the glyph stays hidden from assistive technology.
- A palette that travels (`colorPalette`, `.colorPalette(_:)`, the app's baked preset, the page's kept colour) carries only what a page
  reads: each scheme's scope variables in the engine's order (`PALETTE_VARS`, names not sent, opaque colours as `#rrggbb`) and the two
  theme colours no variable holds; the theme is read back from the variables by the mapping every builder now shares
  (`theme/token-colors.ts`), byte for byte `buildTheme`'s and `buildThemeFromSeed`'s. About 1.8 KB a palette instead of 10.9 KB.
  `PALETTE_ENGINE` is `'2'`: a server solves its saved colours again when it next reads them, and a page solves a palette of engine `'1'`
  itself.

### Documented

- A `NavigationStack(sheets:)` route on the web is a screen of the stack in place of the one under it (kept, out of sight), at its
  address, with Back: what Expo Router's web stack draws for a `presentation: 'modal'` screen (its web `NativeStackView` shows the screen
  in front only). It was described as a gap ("the DOM has no sheet presentation of a route yet"); it is the original's web behaviour, now
  said and tested (`sheet-routes.test.ts`). A file route an original stack presents as a modal is listed in `sheets:` with any of its
  values (`sheets: [Route.deviceDetail(deviceId: "")]`), which Android and iOS present as their sheet.

### Fixed

- Web: Enter in `Composer` sends, in every layout, as the send button would (something to send, not busy, not disabled). Shift+Enter
  (or another modifier) is a new line, an input method's composition never sends, and on a touch device (a coarse pointer) the on-screen
  keyboard's Return stays a new line while the send button sends. The rule is `composerEnterSends`; Allo's and Gemies' chats share it.
- A glass in light mode is no longer a white blob: its veil is the theme's background one surface step toward the foreground (the
  step `surfaceFillOn` takes) at 0.72 (`spec.glass.light.step`, `--glass-step`), as the React original's surface buttons were; the
  web, Android and iOS read the same numbers. Dark mode and floating panels keep their veils.

## 3.1.0

### Breaking

- `ChipRow` no longer takes `.fade(color)`: its ends fade by the row's own mask into whatever is behind it (a card, a panel, a picture), so there is no colour to name. No app wrote it.
- `NavigationStack(action:)` takes the bar's primary action as a view, Bloom's `FAB` (`action: FAB(Icon(.quillPen)).label("New post").onPress { … }`), the
  same slot `BottomBar(…).action(…)` fills, on the web and on Android: an app whose wide shell draws `BottomBar` and whose phone shell draws the stack's
  tabs declares its FAB once (its glyph, label and press, which may follow the screen in front). It was a `Tab` the runtime drew as a FAB of its own,
  which ignored the tab's `onSelect` and could not take a screen's action; no app passed one, and Mention's Android drew no FAB at all. The FAB folds
  with the bar as before. iOS draws no bar action yet.

### Added

- `AudioSession.shared` (ADR 0017): the app's one sound choice, kept on the device, that every `Video` reads; a video is silent when it
  says `.muted()` or the session is muted, the player controls' speaker writes the session, and one video holds the sound at a time (the one
  before pauses, a kept one is superseded). The web plays muted until the page's first gesture brings the saved sound back (a refused
  sound locks it again); Android takes the audio focus only while a video sounds (pauses on a permanent loss, ducks for a short sound),
  pauses when headphones are unplugged, plays muted on silent until the person unmutes, and its volume keys while a video plays
  turn the sound on (up) or off (down to nothing); iOS maps it to AVAudioSession's ambient and playback categories and the volume buttons.
  BloomUI's `MuteButton` (`MediaParts`) is the one mute control.
- `BottomBar(tabs)`: a bar handed its tabs as a list (`[Tab<String>]`), the one declaration of an app's destinations that its stack's
  `NavigationStack(tabs:)` takes on another shell (Mention: the web's bar and Android's stack). The DOM draws each tab by the glyph the
  build imports for its icon's name, and reads the list where it draws it: a badge or a picture that changes changes that tab alone,
  and the bar is not built again (`barTabs`).
- `Browser.clearFragment()`: drops the fragment from the page's address with no navigation and no history entry
  (`history.replaceState` with the same path and query, the entry's state kept), so a one-use token read from
  `Browser.fragment` (`#t=…`) leaves the address bar at once. Nothing off the web.
- `Browser.rememberSignedIn(_:)`: whether the reader is signed in, kept for the page's next first paint (no cookie), so a server's
  first frame for signed-out readers is never shown to someone signed in. Nothing off the web.
- `AreaChartCard` and `TokensChartCard` (BloomUI's `ChartCards` module), ported from the kit's code: a multi-series area chart
  (stacked, overlapping or stacked to 100%; a static period pill or a `Picker` of periods, each with its data, series and delta; a
  header whose number and label follow the hovered category, a delta chip, nice Y ticks, the X axis' categories, a legend) and daily
  token usage (a sharp line over a fading area, idle days a dashed baseline, the plot across the card). Both are composed in `.bloom`
  around `ChartPlot`; their scales, ticks, stacking, delta and numbers are plain functions with their tests (`chartNiceTicks`,
  `chartStack`, `chartOverlap`, `chartFraction`, `chartAxisLabelIndices`, `chartDeltaLabel`, `chartFormatNumber`,
  `chartCompactNumber`).
- `BarListCard` (BloomUI's `ChartCards` module, `import ChartCards`): the dashboard's breakdown list, ported from the kit's code. One
  bar per row behind its label and value (a `Meter` at the theme's second chart colour, 14%, 26% of its emphasis under the pointer), one
  list (`items`, `title`) or several under underline `Tabs` (`BarListTab`), each value its share of the list's total or the value itself
  (`metric: .value`, with `format` and `showShares`), the rows past `limit` faded under a "more" button. One `.bloom` source draws it on
  the web and Android; its numbers and ratios are plain functions with their tests.
- `PriceChart` (BloomUI's `ChartCards`): a price over time as a market's page draws it, over `ChartPlot` and Bloom's `Button`: the line
  in the success or error text by the way it went since its previous close (a short-dashed line across), the fill under it, volume
  bars when there is volume, the range chips under it (`ranges`, `range`, `onRangeChange`), and the scrub's point through a
  `hovered` binding so the screen shows its price. Its scale is `priceChartScale` and its colour `priceChartRose`, with their tests.
- `Code`, `CodeLines`, `Pre` and `CodeBlock` (BloomUI's `Code` module, `import Code`): the kit's code views, ported from its code.
  Inline code in Bloom's monospaced face; highlighted, numbered lines (JavaScript, TypeScript and JSX by `tokenizeCode`, any other
  language plain), wrapped or scrolling sideways, a line's number kept out of a selection; the code card (the card fill, the input
  stroke, a 16 corner) with its header (the language chip, the file name, the diff's counts, Bloom's compact copy button whose glyph is
  a check for 1.6 s after a copy) over the lines. One `.bloom` source draws them on the web and Android. A `Text`'s `.selectable()`
  (and `.selectable(false)`) is drawn by the web, and a `Text` of runs takes `.selectable()` on Android.
- `ComposerPanel` (BloomUI's `ComposerPanel` module): the two-row composer, a card with the prompt (one line growing to ten, Return
  sends) over the model chip (Bloom's menu of every provider's models, the chosen one checked) and send, or stop while `busy` with
  `onStop`. `ComposerPanel(value: $prompt, providers: providers, model: model, onModelChange: { model = $0 }, busy: running,
  onSubmit: { run($0) })`. One `.bloom` source the web and Android draw.
- BloomUI's `Conversation` module (docs/conversation.mdx): one conversation screen for every app that has chats. The thread's list
  (`ConversationLines`: opened at the newest line and following it, the earlier pages' line, a tail slot, the ambient field), the
  bubble (`ThreadBubble`) with its runs, quote, reactions and hover actions, the day label (`ChatTranscript`, `visitDateBreaks`,
  `threadDayLabel`), the skeleton, "is typing" (`ThreadWorking`, `ThreadDots`), the long-press menu (`ConversationTurnMenu`), the
  messaging bar (`ConversationBar`, `ConversationReplyBar`) and the toolbar (`conversationToolbar`). Gemies' chats and Allo's (and so
  Mention's `/chat`) draw it; the thread pieces moved here from Gemies' SDK.
- `DataTable` (BloomUI's `DataTable` module): Bloom's `Table` with a toolbar (a title, a summary and the screen's controls), sorting by
  a column's header (first direction, other, none; text in natural order; empty values last), a checkbox per row with one for the page,
  pagination and an empty state, in the table's own rows or the dashboard's inset ones. It is generic over its rows: a `DataColumn` gives
  a row's `DataValue` (what it sorts by and writes) or draws its own cell, at a fixed width, a share, a basis or a least width in points.
  Beside it: `DataTableSearch` (Bloom's `Search`, 153 wide), `DataTableFilter` (Bloom's `Picker` of `DataTableOption`s), `RowActions`
  (icon buttons with their tooltips and a "⋮" menu of `RowActionItem`s) and `Pagination`. One `.bloom` source draws it on the web and
  Android; the row model is plain functions with their tests.
- `Icon(.faircoin)` and `Icon(.faircoinFill)`: FairCoin's ⊜ (U+229C, CIRCLED EQUALS), a ring with two bars and a disc with the bars cut
  out, glyphs of Bloom's own set on the web, Android and SwiftUI, drawn on the 24-unit box with the Remix line icons' 2-unit weight,
  tinted by the foreground and sized as every icon is. A tab or an action named `.faircoin` selects as the fill.
- `FileBytes` and `FileWriter` (Documents): a file's bytes a slice at a time, never held whole, as standard base64, for an app
  that seals a file itself (end-to-end encrypted attachments). `FileBytes.read(_:offset:length:)` and `size(of:)` read a picked,
  written or fetched file (`blob:`/`data:` on the web; `content:`/`file:` on Android, seeking where the provider gives a file
  descriptor; `file:`/`data:` on iOS); `FileBytes.fetch(_:headers:name:mimeType:cancellation:onProgress:)` streams a GET into a file
  the app owns (a `blob:` URL; `cacheDir/bloom-files`; the temporary directory's `bloom-files`), throwing on a non-2xx answer or a
  cancel; `FileBytes.save(_:name:mimeType:)` keeps a file as `saveFile(data:)` keeps text (`<a download>`, `ACTION_CREATE_DOCUMENT`
  copied streaming, the document picker's export). `FileWriter.create(name:mimeType:)`, `append(_:)`, `finish()` and `discard()`
  write one a slice at a time into a `PickedDocument`; `PickedDocument.release()` deletes an app-owned file on Android and iOS (only
  one inside `bloom-files`) and revokes the `blob:` URL on the web. Android's reads and writes run on `Dispatchers.IO`.
- `BlurHash` (a module of its own): `encode(_:componentsX:componentsY:)` hashes the image at a URL (read as `ImageManipulator` reads
  it, scaled down to at most 32 px on its longer side: the web's canvas, Android's `Bitmap`, iOS's Core Graphics),
  `encodePixels(_:width:height:componentsX:componentsY:)` hashes RGBA pixels, `pixels(_:width:height:)` decodes a hash, and
  `image(_:width:height:)` draws one as a 24-bit BMP `data:` URL an `Image` shows as a placeholder. The hash, its base 83 and the
  BMP are written in Bloom, the same on every platform, and give the reference implementation's hashes and pixels.
- `FileUpload` (BloomUI's `FileUpload` module): a file's drop zone. A press opens the platform's picker, a file dragged in drops onto
  it on the web; a file is checked (extension, size) and handed to the screen (`onFileSelected`), a refused one's message shown and
  told (`onReject`); the box shows the screen's upload (`file`, `progress`: the file's glyph, name, "Uploading 2.4 MB..." and the
  percentage, then "Uploaded successfully!"). One `.bloom` source the web and Android draw.
- `.borderStyle(.dashed | .dotted)` is drawn on the web (Android drew it already): the line of the view's `.border`.
- `GroupedSectionIcon(.glyph).tint(.success)` draws on the web and on Android: a grouped row's decorative badge, the tone's solid fill
  on a 28 disc with the glyph (16) in that fill mixed 60% toward black, as the old kit's `GroupedSectionIcon`. The spec had it and
  both renderers refused it, so apps drew the disc by hand (oxy's `AccountRowIcon`).
- `InputGroup { … }` and `InputGroupAddon { … }` are drawn on the web and Android: one text field's shell (its fill, resting outline
  and ring, lit while anything in it holds focus) around a control and its addons, at least the field's height for its `.size`. The
  field inside draws bare and fills the middle; an addon before it leads (2 before it), one after it trails (8 after it); an addon's
  words are a quiet label, `.divider()` a hairline on its inner edge, `.flush()` its reach to 4 from the shell's edge. `.invalid()`
  paints the error shell and `.disabled()` reaches every field in it. iOS does not draw it yet.
- Jumbo emoji. `String.onlyEmojiCount(max:)` says how many emoji a text is when it is nothing else (whitespace aside): `"😂".onlyEmojiCount(max: 3) == 1`,
  `"hi 😂"`'s is 0. It reads user-perceived characters (ZWJ sequences, skin tones, flags, keycaps and U+FE0F each make one emoji, a text-style `❤` is
  not one), the same rules over one generated table (`generate:emoji`) on the web, Android and iOS, each held to one corpus
  (`compiler/conformance/emoji-only`), and answers a text longer than 24 UTF-16 units per emoji with 0 without reading it. BloomUI's `JumboEmoji`
  module draws one to three emoji alone large: `jumboEmojiCount`, `jumboEmojiFont` (display-2 for one, display-3 for two or three) and the `JumboEmoji`
  view. `Conversation`'s `ThreadBubble` takes the message's `words`: a message that is only one to three emoji is drawn large with no bubble behind it.
- `.onKeyCommand { key in … }` is asked about Backspace too, on the web and Android (a hardware key): a tag field's empty caret takes
  its last tag back with it.
- `Icon(.liveRoom)` and `Icon(.liveRoomFill)`: a speech bubble with three sound bars (Mention's Live Rooms), its outline and its fill, glyphs
  of Bloom's own set on the web, Android and SwiftUI, tinted by the foreground and sized as every icon is. A tab or an action named
  `.liveRoom` selects as the fill. Both paths fill the same under the nonzero and even-odd rules, so the bars are holes on every backend.
- A menu row's picture: `Item("Acme").avatar(DestinationAvatar(url: logo, name: "Acme"), .squircle)` draws Bloom's `Avatar`, 20 across,
  in the row's glyph place (the picture, else the initial of the name on its tint, the skeleton disc while it loads; round unless a
  silhouette is given, `.squircle` for a team or a workspace), as the kit's switcher rows drew a workspace or a person. The web's menu,
  Android's lens menu (the picture drawn in the row from the anchor's icon host) and its menu sheet draw it; the system menu on iOS
  draws its rows' title and subtitle without it.
- The web's menu draws a row's `.subtitle(…)`: the caption in the menu's quiet ink under the label, one column in the label's place
  (it was taken by the screen's toolbar before); Android's menu sheet draws it too, as its lens menu did.
- `@oxy.so/bloom-language/paint-engine`: the colour engine's solving, for a server that solves a saved colour's palette once, where
  it is saved: `colorPalette(color)` (a preset's name or a hex colour) and `recipePalette(recipe)` answer the palette `.colorPalette(_:)`
  draws, byte for byte the theme and variables the page would solve; `PALETTE_ENGINE` names the engine, and `buildTheme`,
  `buildScopeVars`, `buildThemeFromSeed`, `buildSeedScopeVars` and the presets are there too.
- `.onDismissed { … }` runs once a presentation has gone, its exit finished, however it was closed (a button, the backdrop, Escape,
  Back or a pull, the handle, the app setting the binding false), and once: on a `Dialog` wherever it presents (`.presented`,
  `.dialog($open, …)`, `.presentAt`) and now on a sheet's `BottomSheet` (`.sheet(open) { BottomSheet { … }.onDismissed { … } }`),
  on the web, Android (after the sheet's leave or the side sheet's and the card's 280 ms out) and SwiftUI (after the backdrop's fade,
  the full-screen cover's own `onDismiss`). Reopened before it has gone, or taken away with its view while up, it never ran.
  SwiftUI's `Dialog` ran it as soon as its binding turned false, before the sheet had left.
- BloomUI's `SettingsDialogState.close(then:)`: closes the settings dialog and runs the action once it has gone (Oxy's account center
  from "Manage your Oxy account"), in place of a guessed delay; with no dialog up (a native host's settings screen) it runs at once.
- `.refreshable(…)` on a `VirtualList` is pull to refresh on the web too (it drew nothing): a finger dragged down at the top of the list's scroller, or a trackpad's scroll up that starts there (a fling's momentum reaching the top never is), at half its travel, refreshing from 64 px. With `onPull` the app's own view is told the progress; without it the standard disc, Bloom's spinner, comes down out of the toolbar's foot on a line held at the chrome's foot that takes no room and is there only while a pull is. Under reduced motion it fades in instead of turning, and a pull let go short is gone at once. With `onPull` the screen's top toolbar stretches with the pull (`--bl-pull-stretch` on the screen: the row moved and the edge grown by transforms and the edge's own box, nothing in the flow).
- `QueryContent` (BloomUI's `QueryContent` module): what a screen that reads data shows, in one order: its skeleton while the first answer
  is read (never a spinner), the failure with Try again, the empty answer, else the content. It takes `loading`, `failed`, `isEmpty`,
  `retry`, the screen's `skeleton` and, when the screen has its own words, `failure` and `empty`; without a failure of its own it says
  Bloom's "Something went wrong" over Try again in the person's language. A `@Query`'s and a `@PagedQuery`'s `isFailed` is the read
  failed with nothing to show. One `.bloom` source draws it on the web, Android and iOS.
- `ResizeHandle { distance in … }` is drawn by the web and Android: the separator between two panes, the room between them in their stack (8
  across, `.frame` sets it). A drag tells the distance from where it started (reversed right to left), `.onResizeStart` and `.onResizeEnd` its
  ends, `.onNudge` the arrow keys' 16 along `.axis`; `.style(.grip)` shows the kit's 15 by 25 grip, `.style(.pill)` the 4 by 36 bar at 32% and
  55%; a `separator` named by `.label` ("Resize panels"). The Deck's separators draw the same grip (one `SeparatorGrip`, one `.bl-grip`).
- BloomUI's `AppShellPanels(id:width:minWidth:maxWidth:detailMinWidth:show:resizeLabel:list:detail:)` (`import AppShell`): a list beside its
  detail, the list's width the person's to drag within its range and kept across visits (`PanelWidths`, `KeyValueStore("bloom.panels")`); below
  `lg` one panel at a time, the one `show` names.
- `TopToolbar(title).presentation(.section)`: the toolbar of a section of the content (a feed band's
  "Who to follow" and its "See more", a profile section's title and its "Edit"), written where the
  section is, as SwiftUI's section header with its trailing button. Its title is the headline in bold
  (16 on 24) in the text face, one line with an ellipsis, a heading of the second level; its items are the Buttons as
  written, not the floating toolbar's glass islands. It is in the flow (no inset, no row height, no
  safe area, no edge) and speaks for no screen, sheet, dialog or panel: none of them takes it for its
  toolbar, so it has no Back, close, grabber or panel controls. The DOM draws it as
  `bl-section-toolbar`, Kotlin as `SectionToolbar`.
- BloomUI's `SettingsDialog` rows that run an action (`SettingsDialogPage(id:title:icon:action:)`, the kit's settings row with
  `onPress` and no page: "Manage your Oxy account", a billing portal): pressed, the row runs it instead of opening a page, on the
  web's dialog and on the native list alike. It is never selected, never the first page shown beside the rail, and has no chevron
  in the list on its own. `SettingsDialogPage` and `SettingsDialogGroup` are no longer `Equatable` (a row may hold its action).
- `SettingsImagePreview(image:aspectRatio:)` (BloomUI's `SettingsDialog` module, `import SettingsDialog`): a settings row's picture of
  the image it sets (a profile's banner, a cover), at the row's end as a profile photo's row wears its `Avatar`. As tall as that avatar
  (40), as wide as `aspectRatio` makes it, the image cropped to fill it with a hairline edge and corner 8; with no image, the muted fill
  and the image glyph. One `.bloom` source draws it on the web, Android and iOS.
- `SettingsTextField` (BloomUI's `SettingsDialog` module): a settings row's text field, Bloom's small `TextField` 202 wide that edits a
  draft and commits it on Return or when the caret leaves, only when it changed, saying "Saved" (a toast) unless `savedToast` is off.
  `SettingsTextField(label: "Name", value: name, onCommit: { save($0) })`, with `placeholder`, `icon`, `keyboard` and `disabled`. One
  `.bloom` source the web and Android draw.
- `.sharedElement(id)`: a view that is the same thing on two screens (a post's video in the feed and its page's player) moves between
  them as the stack changes screen, its box, corner and clip on one curve, and back the same way. The web names the pair for the change
  (View Transitions; FLIP without them) and draws only the live picture when both ends show the same `<video>`, so a video plays on with
  no frozen frame, poster or cross-fade. Android draws it above both screens on the push's own progress (interruptible, following the
  predictive back gesture) while the pushed screen fades in; SwiftUI zooms the pushed screen out of it (iOS 18). Reduced motion changes
  the screen at once.
- One player is one playback wherever it is drawn: on Android the newest view of a `VideoPlayer` takes the same media3 player from the
  view that had it (any player, not only a kept one), with its source, position and buffer, showing that view's last frame until its
  own surface has the next one; the view it left gets it back as the newer one goes. A playing player's decoder let go by its view is
  kept for the next view of it for a moment (a paging list composes its page a frame later), and a view whose surface is not there yet
  leaves the decoder drawing where it drew (media3 released its codec when its surface was cleared). A view another one shows the player
  for no longer pauses it for being covered or off screen. On the web the view that takes the `<video>` says again how it sounds and
  loops, and a covered screen leaves the video of a shared view the change moves playing.
- Android: a pushed screen's slide starts once the screen has been composed and drawn (two frames), so a long first frame no longer
  makes it leap past its beginning.
- BloomUI's `MediaPlayers.shared.player(id, url:)` (MediaParts): one `VideoPlayer` per video for the app, so the feed, a watch page and
  a reel draw the same playback.
- BloomUI's `Sidebar(team:)`: the active workspace as a switcher at the top of the sidebar (the kit's `team` with
  `teamPlacement="topToolbar"`), `SidebarTeam(name:avatar:person:menuLabel:menu:)`. Its trigger is the team's picture (32, the
  squircle; the circle for a person's own workspace, `person: true`; the skeleton disc while it loads) centred in the lane the
  panel's controls share, and, in the slot that clamps while the panel collapses, its name and the up-and-down chevron; hovered a
  ring in the border colour, focused the sidebar's ring. It opens the app's rows (`menu`: its workspaces as `Item`s with their
  `.avatar`, `.subtitle` and `.checked`, its actions in a `Section`), named by `menuLabel` ("<name> menu" without one). It takes
  the logo's place in the header row when the sidebar has no logo (in the docked panel, the rail and the drawer), and sits under the
  row when it has one.
- BloomUI's `TreeSection` (`import Sidebar`), a labelled section of the sidebar's tree ported from the kit's `SidebarTreeSection`, drawn
  by the web, Android and iOS from one `.bloom` source: its heading (a disclosure when `collapsible`, its `actions` at its end), its
  status (`loading`, `error`, `emptyLabel`), and its rows (`TreeItem`: a glyph or a `leading` view, a label over its `description`, a
  `meta` chip, `actions`, an `href`), one step denser than the sidebar's rows (`sidebarTreeMetrics`), each opening into its
  `children` 16 further in under a disclosure lane every row keeps once one nests, open by `expanded` (the app's with
  `onExpandedChange`). `actionsOnHover` (a row's or the heading's) shows the actions while the pointer is over it or the keyboard is
  in it, on a window with a fine pointer; on a touch screen they always show. The spec's `TreeSection`, `TreeFolder` and `TreeItem`
  nodes, which no runtime drew, stay the embedded language's; an app that imports `Sidebar` gets BloomUI's. Docs:
  `docs/sidebar-tree.mdx` (with Sidebar's team switcher).
- `StatCards` and `StatCard` (BloomUI's `StatCards` module, `import StatCards`) and `UsageCard` (BloomUI's `UsageCard` module, `import
  UsageCard`), ported from the kit's code. Stat cards are a dashboard's headline figures: each card its icon, label, value and change
  (the chart cards' `ChartDelta`, drawn as their new `ChartDeltaChip`), a sparkline or status at its corner (`accessory`), in the plain
  look (132 tall) or the footer look (a tinted tile, a display value, a band with the delta pill), in a grid whose columns follow the
  window (`statCardsTiers`: plain 2, 3 or 4 from lg; footer 1, 2 from sm, 3 from lg or 4 from xl). The usage card shows what is used of
  a capacity (a bar of each bucket in the theme's chart colours that opens to its breakdown, free space and groups) and a plan's rolling
  limits with their reset and a plan link. One `.bloom` source draws them on the web and Android; what they compute is plain functions
  with their tests.
- `TagField` (BloomUI's `TagField` module): tags as removable chips with the caret after them and the vocabulary offered underneath,
  in Bloom's `InputGroup`. A comma commits (a paste of several too), Return commits what is typed or the active suggestion, Backspace
  in an empty caret takes the last tag back, the arrows move through the suggestions; a duplicate is refused in silence and a full
  field (`max`) says so. `TagField(tags: $uris, label: "Redirect URIs", placeholder: "https://example.com/callback")`. One `.bloom`
  source the web and Android draw; its rules are plain functions with their tests.
- `TopToolbar(title).accessory { … }`: a row under the bar's row, across the bar (a page's tabs), drawn by the DOM and Android as the
  old kit's `accessory`: part of the bar (its edge, veil, border and docked fill cover it, it stays with the bar as the screen scrolls,
  and the content starts under it), 12 in from each side and 12 above the bar's foot, its top 8 below the row's controls. A toolbar
  whose only content is its accessory is not empty. iOS does not draw it yet.

### Changed

- Code nothing called is gone from the DOM runtime: the avatar engine's old procedural motion, pose blending and mood setter, its
  character resolvers and SVG id guards, the eye-ink frame painter and the face's reference projection, `createRectangle` and three
  unused corner roundings of the shape morph, `settleMarks`, and imports nothing read.
- One `own` (a node's own modifiers, `nodes.ts`) and one `element` (the element a modifier chain's node is, `core.ts`): six modules
  had their own copy of the first and five of the second.
- `FileUpload` shows an upload's progress as the kit did: a 2 line in the primary running round the box's outline from the top
  centre clockwise (`ProgressOutline`, 1 in and 15 round in the 16 round box, easing over 200 ms), over the box's own outline;
  the percentage pill stays the busy column's first row.
- The DOM runtime's generated stylesheets (`styles.generated.ts`, `structure.generated.ts`) are written a top-level rule per line instead of one minified line: two changes to different rules of `nodes.css` no longer conflict on the whole file. The CSS is the same but for the newlines between rules (about 2 KB more in `bloom.css` before compression).
- A picture that does not load (`Image`, the media viewer's page; a 404, a refused fetch, bytes that do not decode) shows Bloom's failed-media state instead of a blank box, on the web and Android: the placeholder fill (`mutedFill`) with the picture glyph at its centre in the muted ink, 40% of the box up to 32. The browser's broken-picture mark and alt text are not shown; a load that succeeds (another address) takes it away. An Oxy size that fails is still asked again as the original first, an avatar keeps its own disc and a video still says it is unavailable.
- `MuteButton(look:)`: `.glass` (a glass circle, over a feed's video or a reel) or `.plain` (the glyph alone, in a story's chrome). The
  stories' sound button is the MuteButton (BloomSocial now depends on BloomUI), so the app has one mute control.
- A sheet's and a dialog's header is Bloom's `TopToolbar` (ADR 0018). A bottom sheet's grabber is the top of the toolbar that speaks for
  it (the screen's in the sheet, or the sheet's own bare one: the 16 strip alone), not a block of its own: the title sits right under the
  grabber, the room the toolbar reserves counts the strip, and a drag on the whole toolbar moves the sheet. Kotlin's toolbar draws it in
  its top padding and the sheet's bare strip is a row of the card, not a handle laid over the content. A `Dialog`'s `.topToolbar(…)` is
  the same toolbar, its content that toolbar's screen, ending with the dialog's close (the old `{ title, largeTitle }` is read as one);
  the DOM's own dialog bar is gone. BloomUI's settings dialog draws each pane's toolbar instead of a bar of its own.
- A floating panel's glass (a menu, a submenu, a hover card, a popover, a select's list, a context menu, a date picker, a dialog, a sheet)
  is clearly more opaque and more blurred, on the web and Android: its veil is 85 % light and 78 % dark (was 50 % and 40 %) and its
  blur 10 dp (`spec.glass.overlay.blur`, the web's `--glass-overlay-body`, Android's `GlassTokens.OverlayBlurDp`; was the island's
  5 dp), so a Follow button or text behind it no longer shows through. A bar's islands and toolbars keep their glass.
- A bottom sheet's grabber is the header's first row, the sheet's own toolbar above what scrolls, and the toolbar of the screen it holds is
  the row right under it (ADR 0018): nothing scrolls under the grabber, which shows the sheet's own surface, and the screen's toolbar fades
  the content from its own top, as the original sheet did (with the strip inside the screen's toolbar, its edge laid a dark band over the
  grabber). Both are the sheet's handle. On Kotlin a full-screen sheet's toolbar pads by the safe area with `TopToolbar(…).safeArea(true)`
  (the screen's `topToolbarSafeArea`).

### Performance

- The DOM runtime's computations allocate half as much and run faster: what a computation owns and its cleanups are made only when
  it has any (most bindings have neither), the signals it read are an array instead of a set, a run no longer copies them, and a
  write schedules its observers without copying them first. Measured in Bun: 50 000 bindings are made 3x faster in half the memory
  (639 to 319 bytes each), a round of writes reaching them runs 2.6x faster and re-running owners that rebuild their children 5x faster.
- A binding that read no signal and made nothing (a constant: `$r(() => props.title)` of a plain prop) is no longer kept by its owner:
  it never runs again and has nothing to dispose. 100 000 of them took 458 bytes each and now take 63, and disposing them costs nothing.
- On the web a number, a date and a relative time are formatted with one `Intl` formatter per locale and options, made once and kept,
  instead of a new one per call: a feed formats a count and a time on every row (a compact count 8 µs → 0.4 µs, a relative time 5.4 µs →
  0.7 µs in Node).
- Web: the bar's title of a `.titleDisplay(.large)` toolbar fades in on a view timeline of the large title (CSS, on the compositor):
  no scroll listener measures both boxes on every scroll any more. A browser without view timelines (Firefox) keeps the listener.
- `SocialButton` ships Oxy's mark and every provider's name and colour; the other marks (`social-marks.ts`, 46 KB) load the first time a
  button draws one, its glyph's square held at its size until then, so a page whose only social button is Oxy's never carries them.

### Documented

- [TV](docs/tv.mdx): the design for Android TV and Google TV as a form factor of the Android build (`app.tv`), D-pad focus
  (`.focusSection`, `.defaultFocus`, the focus look from tokens), the 10-foot layout, the TV player, the device sign-in through Oxy's
  existing flow, and Mention's Watch app for TV.

### Fixed

- `ActionBar { … }.trailing { … }` (and a `TabItem`'s trailing) draws every view its builder gives on the web, not only the first: a post's
  bar wrote `.trailing { Save; if canTranslate { Translate }; if owner { Insights } }`, and Translate and Insights were dropped, so Mention's
  "Translate post" never showed.
- A video's column of actions (`ActionBar { … }.axis(.vertical).size(.lg)`, Mention's Clips) is laid out at the original
  `EngagementBar`'s geometry again on the web and Android: a 28 glyph over its 13 count (the web's `lg` and `xl` rungs had
  been 24), each action at least the 44 target with 4 above and below and 6 each side (an action with no count a 44 square),
  the count on the face's own line. Making the action a compact Button (ADR 0015) had dropped the target and the padding, so
  the column shrank to its glyphs.
- Android: a swipe that moved the tab pager presses nothing under the finger. A swipe right on a video post opened the camera page and also pressed the post (Clips opened under the camera, and Back from the story editor landed there); the lift after a pager drag is consumed before the pages see it, as Android's views get ACTION_CANCEL once their parent intercepts. A tap still reaches what it lands on.
- A screen's bottom toolbar that holds its own room (`inset`, `inline`: a composer's bar, a reply bar) no longer lets the content show through it on
  the web: in the document's flow it is sticky over what scrolls, so it is drawn on the surface it sits on, as the original's footer was. And the caret
  of a field or editor in that screen stays above it: typing at the foot of a long text scrolls the content until the caret line clears the bar by 8
  (a text field's caret line measured from a copy of its box), where the browser's own reveal kept it in the window but under the bar (Mention's
  quote composer).
- `Button(…).weight(.semibold)` draws on Android: the Kotlin `Button` takes the weight its label (or the texts of a `Button { … }`
  that name none) is drawn at, over its size's; the emitter already passed `weight =` and the build failed. `FollowButton`'s label
  is semibold by default through it, as the old kit's `FollowLabel`, on the web through the Button's `.weight` too.
- `Divider(Text("or"))` draws its label on the web: the label sits on the line between two lines, `body-medium` in the secondary
  text colour, 12 from each side, as Android's labelled `Divider` does; the web dropped the label and drew a bare hairline.
- A screen the stack keeps under the one in front (or a tab kept out of sight) claims nothing of the document's head on the DOM: its `.documentTitle`, `.documentMeta`, `.documentLink` and `.documentStructuredData` are let go while it is covered and claimed again in front. Before, a post pushed over a profile showed the profile's canonical, description and structured data, and every screen after a video kept its description.
- A screen's claim on the document's head ranks over the app's around the screens on the DOM, whichever was made first: `.documentMeta("robots", "noindex")` on an app's `NavigationStack` is every page's robots but those whose screen says its own. Before, the stack built its first screen before the layout's modifier ran, so the layout's claim was the newest and hid the home screen's `index,follow`.
- A screen's bottom toolbar whose view draws nothing (`.bottomToolbar(Group { if signedIn { ReplyBar() } })`) holds no room on the
  web: it kept its 12 of foot padding under an empty bar.
- `FollowButton` is Bloom's one `Button`: on Android it hands its two words to `Button(content: …)` instead of drawing its own
  height, padding, corner, glass and label type, and on the web its words take the Button's label type and padding (no 14/600
  type or zero label padding of their own); while following it takes the Button's `.pressed` paint on both. Tests keep a
  surface or a type of its own from coming back.
- `FollowButton`'s words on the web take the Button's label size (14 at `md`): they were Bloom texts, whose 13 default stood over the
  Button's type once their own 14 was gone.
- On the web a full-screen sheet (`.sizing(.fullScreen)`) and a sheet with `.dragIndicator(.hidden)` draw no grabber and reserve no strip for
  it again: the rule that draws a sheet toolbar holding the grabber though it is empty outranked `[hidden]`, and Mention's stories viewer and
  Gemies' camera showed a bottom sheet's handle at their top. The hidden sheet toolbar now gives the grabber back, and its rule comes last.
- `GroupedSection { … }.caption("…")` draws its note under the rows on the web, as on Android (caption-1 in the secondary text, 20 in
  from the card's edges, 6 under it); the web dropped it, so a settings section's footer (Mention's channel byline, the upload quality
  choice) never showed.
- A plain click on a link to an address of the app (`.link("/@pepe")` with no `.onPress`, an absolute URL of the page's own
  origin, or any other `<a href>` of the page such as Markdown's) moves the page's stack instead of loading the whole page
  again, and a `.link` to this origin's URL no longer opens a new tab. Another origin, a path no route names, a modified or
  middle click, a `target` or `download` stay the browser's.
- `mount` takes away the page's "The app could not start" line when the app draws after all, instead of drawing under it.
- A press on a control inside a pressable view is the control's alone on the web, as SwiftUI and Compose resolve nested presses: the
  innermost interactive element takes the press (`inner-press.ts`). A trend's ⋯ opened its menu and the trend's screen too, because a
  `Menu` whose trigger is a plain view with the button role let its click go on up to the row's `.onPress`. Now `.onPress`, a list row's
  press, `.link(href)` around a row, `.onDoubleTap` and a video's tap leave a click on a button, a link, a menu's trigger, a toggle or a
  field in their content to it (pointer, touch, and Enter or Space on the control), with no `stopPropagation` in the control; a link
  around the row does not open either, and `.pressFade` and a list row's pressed fill stay off while the control is pressed. A disabled
  control is no control: the press goes to the row. A `Button` with no press of its own now keeps its click from the row as well.
- A field no longer loses its focus after the first key when its model is an `@Observable` a parent view observes too (oxy's
  sign-in on mention.org kept only the first character of "Email or username"): a view's `$observed` held the model through the
  parent's getter, so every write to a field only the parent reads ran again what the view built from the model (its
  `switch flow.stage`), with a new input. The DOM now holds the model by its identity: a view runs again on its own fields, and
  on a new model.
- Web: a view that fills the width or the height (`.frame(width: .full)`, `.frame(height: .full)`) keeps filling it with its
  `.overlay(…)`: the overlay's cell takes the view's room. It hugged the view, so a full-width box with an overlay was as narrow as
  its content and centred in its column: FileUpload's upload box, its progress round its edge, was 175 wide in a 363 column on the
  Pixel.
- A screen's `.documentTitle` shows over the server's title of a page served with a document origin (ADR 0013) from the
  first frame, and the title follows the screen in front on every navigation; the server's title stays while no screen says
  one, the app's own (`App(title:)`) at another address. The other claims the server's head says stay held at its address.
- BloomUI's `SettingsDialog` draws its pages on the web again. Since each pane got Bloom's TopToolbar, the screen the toolbar makes stood in the
  panel's row at its toolbar's height only: the page's scroll was 0 high, so every page was an empty pane under its title (Mention's settings,
  beside the rail and in the compact dialog), and the pane was as wide as its longest line, its close past the panel's edge. The pane's screen
  takes the panel's height and the row's room left. `ui/checks/settings-dialog.mjs` (the shell browser checks) opens the dialog at 1280 and
  390 and holds a page's content, its close and a page opened from a page in sight, and a long page scrolling inside the pane.
- `.sharedElement(id)` moves the picture, not only the box: a video or a picture shown whole in one view (`contain`, a feed's card) and
  filling the other (`cover`, a reel) changes its fit on the move's curve, its frame going from where the first view drew it to where the
  second draws it, instead of jumping to the second's crop on the first frame. The web places the new picture in its View Transitions group
  (and samples the FLIP), Android draws the overlay's picture by the same geometry (`SharedFlight.kt`, held to the DOM's by a JVM test);
  a `Video` in a shared view says where it draws its frame.
- A sheet whose content is a lazy view in a `Deferred` (`.sheet(open) { Deferred { ShareSheet() } placeholder: { … } }`, the view a
  `BottomSheet`) is that BottomSheet once its chunk loads, on the web. The sheet read what its content was when it built it, the
  placeholder then, so the BottomSheet the view drew later was a template inside a plain sheet that painted nothing: Mention's share
  sheet, Insights, Add to list, Add to starter pack, the live room and community notes opened as an empty panel until the page had
  preloaded their chunks (always, under `bloom dev web`). The sheet builds its content again once the Deferred's views have loaded, in
  the same task. Android and iOS draw a Deferred as its content and were not affected.
- On Android a screen in a sheet whose toolbar says `.scrollEdge(.soft)` fades its content under the toolbar's row (there is no status bar in a
  sheet to fade under): Ask Alia's conversation stood under its title with no fade.
- Web: a framed `AppShell`'s context column in the document has the protected zone a pinned card has (`app-shell-context-frame`: `--bl-frame-top` and `--bl-frame-bottom` are the gutter). What sticks in it (`.sticky(.top)`, Mention's rail search) is held at the panels' top inset, level with the main panel's toolbar, instead of rising into the gutter to the window's top (0 -> 8 in Mention), and what scrolls under it is veiled in the gutter, as the card's frame veils its own.
- Web: `.sticky()` holds its view on every page that uses it. The stylesheet's `[data-sticky]` rule was kept only on a page with a list's dock mark, so `AppShell`'s sticky sidebar and context column in the document scrolled away with the page (12 -> -944 in the shell browser checks).
- Web: a bounded `AppShell` (`scroll: .bounded`) scrolls each of its screens again: a screen in its own cells (a side column, the main card, each screen of a split column) is the scroller of its content, as tall as its cell, its toolbar sticky at its top. Its screens grew as tall as their rows, past the window, and nothing scrolled them.
- Web: a Deck's engagement panel can be dragged taller than it opened. Its handle measured what the panel holds beyond its box from its inner scrollers, which no longer scroll (the card is the scroller of its screen), so the card above could not be lifted; the arrow keys only went the other way.
- Web: a Deck's card keeps its least height (224, an engagement panel 128): the bounded host's rule zeroed it, and the handle could squeeze the card above to nothing.
- Web: the shell's main stack keeps where its screen was scrolled when the layout moves it (the Deck turned off or on, the window across `lg`): the place was its own scroller's, and the screen is now scrolled by its host (a Deck card, the page).
- A stack's places stay as they were left when an app's own navigation opens them again: Home pressed in the sidebar or the web's bar
  from Explore or Clips was a new Home under the browser's history (its skeleton, its feed read again, the scroll at the top), while Back
  showed the kept one. On the web the root and each tab's page pushed anywhere in the stack are now the screen they already are, from the
  first frame (the same nodes, no `.task` run again, the document where it was left), and the press is still an entry of the browser's
  history. `NavigationStack(destinations:)` names the app's other places (the ones its sidebar or a bar it draws with `BottomBar` opens):
  each is kept the same way once shown, and comes back at the address it was left at (Clips at the reel in front). On Android and iOS a
  destination held under the screen in front comes back with the screens over it gone; iOS's `push` of a tab's route chooses that tab with
  its own stack, and of the root pops to it.
- The tab in front pressed again on the web does what Android's does: scrolled down, its page goes back to its top; at the top it is the
  tab's `.onReselect`; over a screen pushed on it, it pops to its page.
- A text field's caret stays where the person put it. A list kept by its items (`for` without `.id`, a `VirtualList` without
  `.itemKey`) keeps every row whose item equals the one before (`keepSame`): a screen whose rows are values made again on each
  keystroke kept its search field as the same input, where before each letter made a new one and `.autoFocus()` put the caret at
  the end (Mention's Search: a letter typed at the start of the query jumped the caret to its end). `TextField`, `SecureField`,
  `TextEditor`, `Search` and the command palette write their input only when the binding's text differs, never during an input
  method's composition, and a focused input keeps its selection in the text around the change (`writeFieldText`).
- `toast(…)` with no page to draw on (`bloom test`, a server's render) returns its key and draws nothing, instead of throwing into the code
  that told it.
- `Video` keeps its poster until the video's first frame is on screen, in the same box with the same fit, so a reel never flashes empty or
  jumps in size as it starts. The web waits for the frame to be presented (`requestVideoFrameCallback`), not only decoded: Chrome on Android
  showed the empty box for up to a sixth of a second as a Clips reel slid in. Android fits the picture to its shape in the same step the
  poster goes: a page prepared beside the one in front showed its first frame squeezed to the screen until it played. A video's poster draws
  no placeholder fill of its own on Android.
- A paging list tells its page in front once the scroll rests on it (the web's `scrollend`), as Android's pager tells its settled page: the
  page that plays and the warm ones beside it change after the swipe, never in a frame of it. Android's pager snaps as Reels does (a page
  rests in about a quarter of a second, and its video starts then).
- The web's players reuse their `<video>` elements: one given up is taken by the next player, with nothing of the last one's left. On
  Android a paging list's warm pages load nothing ahead while Data Saver is on over a metered network, as the web's do for Save-Data.

## 3.0.0

### Compatibility

- Released with `@oxy.so/bloom-language-compiler` 2.0.0, whose web builds embed this runtime. The package no longer has a
  peer on `@oxy.so/bloom` (the React kit), which is not released from this repository any more.

### Breaking

- The package is Bloom's web runtime only: `./dom`, `./dom/glyphs` and `./text`, published from source. The React runtime (the root entry, the families, `./router`, `./screen-host`) and the React interop host (`./dom/react`, `$react`, `$slot`, `$hooked`, `$dom`) are removed. It lives in `runtime/web/` of the repository.
- Glass is one new system (ADR 0014, `docs/glass-material.md`): `glass(view, options)` makes every glass (glass buttons, `ButtonGroup`, the
  bottom bar, `.glass()`, `.blur()`, menus, popovers, list boxes, hover cards, date pickers, sheets, dialogs, a search's plate), one rule
  draws it (`.bl-glass`: the body frosts and on Chromium bends at its rim, the rim is a specular line lit from the top left that follows the
  shape, a soft shadow outside), its look is the theme's `--glass-*` tokens. Removed with no alias: the kit's material rule (its live and
  baked presentations, the edge light's second backdrop and its top-and-bottom masks), `bl-live`, `.bl-blur`, `--bl-backdrop`,
  `--bl-own-backdrop` and every `--bloom-surface-filter`, `-highlight-filter`, `-edge-glow`, `-corner-y`, `-presence`, `-solid` variable.
  The flat material (`.bl-material`) is its fill alone: solid, subtle and outline buttons, switches and fields lose the edge light they
  borrowed from the glass.
- `ListSelectionBar` and `AppShellMenuButton` (and the bar's own `.onSelectAll` and `.onClear`) are no longer language nodes: they were spec entries no backend drew and no app used. A list's selection bar is the app's own stack of `Button`s; a shell's menu button is a `Button`.
- BloomSocial's `StoryAvatar` and `StoryRingButton` lose `gapFill`: a ring's gaps are cut out, not painted. The gradient's middle is cut out round the picture (the 2.5 gap shows what is behind the avatar), the "+" badge and its 2 gap are cut out of the ring and the picture, and `outerGap` is room round the ring inside the avatar's box (`storyRingBox(size, outer:)`), its own element, so the box is the full size on the web too (it was 82 for a 90 box).

### Added

- `Accordion($open) { AccordionItem(id) { AccordionTrigger(label); AccordionContent { … } } }` is drawn on the DOM (`accordion.ts`) and Android (`Accordion.kt`): a `String` binding opens one section at a time, a `[String]` each on its own; the trigger is a button in a heading with `aria-expanded`/`aria-controls` (TalkBack's expanded or collapsed), the content a labelled region, `inert` while closed; the arrow keys move between triggers on the web; the height opens from its content (a grid row from `0fr` to `1fr` on the web, `expandVertically` on Android) and the chevron turns. Before, a build that used it stopped at B0960.
- `Action(…).loading(busy)`: an engagement action that is busy (a translation being asked for) draws Bloom's spinner, 16 in the resting colour, in its glyph's place and takes no press, as `EngagementAction`'s `busy`. Web, Android and iOS.
- BloomUI's Deck draws on Android (`Deck.kt`), as the DOM's `deck.ts`: `DeckRow` (the panels `gap` apart and from the edge,
  scrolling across when wider than the window, `.revealPanel(id, key)` once per key), `DeckPanel` (`.panelWidth` within
  `.resizeRange`, `.panelGrow` sharing the room left up to the widest), `DeckPart` (the clipped card, by `.partWeight`),
  `DeckSeparator` and `DeckPartSeparator` (a drag hands back `onResize` and `onResizePair`), `DeckHandle` (a drag lands the
  panel in the nearest slot; assistive technology moves it one place or to an end) and `DeckAdd`.
- `.fullScreenCover($open, Gallery(items))` draws on Android: the runtime's `GalleryCover`, as the DOM draws it. A pager of the pictures fitted to 0.9 of the screen at `.mediaCorner`, a tap, Back or a vertical drag past 0.15 of the screen closing it, two fingers zooming to 3 and one panning while zoomed; the "2 / 5" pill with the dots or the strip, the alt text, and Share through the system's chooser. The backdrop is the kit's 0.92 dim (no blur in the app's window), the theme's background with `.style(.page)`. It was emitted as a parameter of the view, which did not compile.
- Android opens links where they go, through one opener the activity's root provides (`LocalUriHandler`: `@Environment(\.openURL)`, `Link`, a text's link runs, Markdown's, `push(href:)` to another site, `Browser.open`): a web address the app answers itself (its App Links, `bloom.json`'s `links`) at its route, any other `http(s)` address in the in-app browser (a Custom Tab, its toolbar in the theme's colour, its share menu, warmed up as the app starts; the default browser where no Custom Tabs browser is installed), and `mailto:`, `tel:` and other schemes in the system's apps. The generated project carries `androidx.browser` and the `<queries>` that make a Custom Tabs browser visible on Android 11+.
- Android draws `TopToolbar(…).titleDisplay(.large)` as the DOM and SwiftUI do: the large title (32 on 38, bold, in the display face) and its second line are the first row of the scroll that speaks for the screen (`ScrollView`, `VirtualList`), under the bar, and the bar's title fades in as the large one scrolls under it, from 35 % of its line over the next 55 %. A dialog's or a sheet's screens get it with their toolbar.
- On Android the stack's tab bar folds as the page in front scrolls, as the web's does: down past the first 24 dp the glass capsule folds to its glyphs (62 to 44 high, 68 narrower, on its foot, the labels gone) and the action steps aside (it fades, shrinks to 0.85 and gives back its room), up it opens, at the top and when a tab is chosen it is open; 250 ms on the bar's curve. The bare bar does not fold.
- Android: a `NavigationStack`'s tabs are pages a horizontal swipe moves between, the content following the finger and the bar's plate following the pages; each page is composed the first time it is shown or comes beside the one in front and kept with its state and scroll; a tab pressed slides there; the page settled on is the tab chosen (its route). A nested horizontal scroller moves first within its bounds; a screen pushed over the tabs takes the swipe; a tab with an action of its own (a signed-out Profile's sign-in) is reached by its press only. A swipe the content cannot take (the first tab dragged towards the start) reveals `AiChatShell`'s drawer as the finger moves, settled by the fling or the half way.
- `AgentAvatar` on the DOM draws every character, as the kit's `VectorCharacterAvatar` did: a look built from its parts
  (`shape`, `eyes`, `eyewear`, `accessory`, `eyeSpacing`, no preset; a gemie's own) is drawn live by the runtime's engine
  (`agent-avatar-engine/live.ts`) over its catalogue (`src/agent-avatar-catalog/`, one module per asset and payload, written by
  `scripts/avatars/catalog.ts`), both loaded the first time a page draws such a character. Each frame of a clip is made the
  first time it plays and kept, shared by every avatar of the same look and mood. `.mood(.sad)` (the kit's `vector-mood.ts`)
  shakes the head once and leaves the character dejected over every clip; under reduced motion it is the settled still.
  `AvatarGroup` draws a member built from parts as a character too.
- `.cutout(width:height:corner:…)`: a rounded box (a capsule without `corner`) cut out of the view beside the circle, on the DOM (an SVG rect excluded from a full mask layer, placed and scaled by custom properties) and Android (`drawRoundRect` with `BlendMode.Clear`); `diameter` is no longer required.
- A ZStack holding a cutout keeps its layers in their written order on the DOM (`.bl-z:has(.bl-cutout) > * { isolation: isolate }`): a mask makes a stacking context, which the browser painted after the layers in flow, so a story ring's masked gradient was drawn over its "LIVE" pill.
- BloomSocial's "LIVE" pill has a declared box (`STORY_LIVE_WIDTH` 28.5 by `STORY_LIVE_HEIGHT` 13, rounded 4) and its 2 gap is cut out of the ring and the picture (`STORY_LIVE_GAP`), not a border in the page's colour; same size and place.
- BloomUI's `BloomPreferences` (`import SettingsDialog`, the kit's `preferences`): the person's haptics and video-autoplay preferences, kept on the device, with their settings rows `HapticsSettingRow` and `VideoAutoplaySettingRow` (words in `BloomPreferencesLabels`) and `autoplaysMedia` for a video's `.autoplay(_:)`.
- BloomUI's `SettingsDialog` (`import SettingsDialog`, docs/settings-dialog.mdx): the kit's settings modal in Bloom's language. The app declares its pages
  (`SettingsDialogGroup`, `SettingsDialogPage`: id, title, glyph) and each page's view; Bloom opens them as a dialog on the web (the list as a 274 rail beside the
  page from `lg`, the list and then the page below it, in the language's `Dialog`) and as screens of the navigation stack on Android and iOS (the list, then each
  page pushed with Back). `SettingsDialogState` is the app's one state (`open(page)`, `show(page)`, `leave(route)`, the settings route the stack pushes); `SettingsDialogScreen` is
  the settings route's screen and `SettingsDialog` the shell's dialog. Options: `pageTitle`, `header`, `pageActions` and `labels` (with an optional search).
- `BreadcrumbItem(…).hoverMenu { Item(…) … }`: a menu of related pages on a breadcrumb item, as the kit's
  `HoverNavigation` was. On the DOM it is Bloom's menu (the panel `Menu` draws, now `menu.ts`'s shared `menuPanel`) that
  opens while the pointer rests on the item (400 ms) or keyboard focus lands on it, stays while the pointer travels onto
  it, closes 150 ms after the pointer leaves both, and closes at once on a press of the item, which still goes where it
  goes; ArrowDown and ArrowUp move into it, a touch opens nothing. On Android a long press on the item opens it. The spec
  types `.hoverMenu` as a builder of rows (it was a TypeScript value no backend drew, B0960).
- Android's Button takes `.selected(on)` (`.pressed`'s name in ADR 0015) and `.fullWidth()`, as the web's does.
- `.wash`, a colour role: the soft wash over content (a quote in a bubble, a contact's card, a map's frame), the text colour in scope at
  `spec.glass.wash` (8 %), translucent: `--wash` on the web (made again in each colour scope and scheme), `Colors.wash` on Android, the
  theme table's `wash` on iOS.
- `bloom dev web` prints the page's errors in the terminal, as Metro does: an uncaught exception, an unhandled rejection or a `console.error` in the browser (the phone's too) is printed with its stack beside the compile problems.
- `B0508`: a warning on `.margin`, `.offset`, `.position` and `.zIndex`. A view is placed by the stack it is in (`spacing:`) and its container (`.padding` at the edges); the warning names what to use instead.
- `.cutout(diameter:x:y:over:scale:dx:dy:)` on any view, on the DOM and Android: a circle cut out of the view, its background included, so what is behind it shows through: a real gap round an avatar, never a ring painted in a fill. Its place is declared (its centre from the top leading corner, the view's centre without one), never measured, and with `over:` it follows a `.scrollLinked` view about its centre. The DOM masks the view (`.bl-cutout`, a radial `mask-image` over custom properties, a scroll-driven animation for `over`); Compose draws the view in its own offscreen layer and clears the circle (`bloomCutout`, `BlendMode.Clear`).
- `CoverHeader(cutout: CoverCutout(diameter:leading:collapse:scale:drop:))`: the avatar at the start of the content's first row cut out of the band with its gap, following the avatar's collapse as the page scrolls.
- `UserHoverCard`'s banner is cut round the avatar (`.bl-cutout`, 70 across on the band's foot): the 3 gap shows the card, not a ring painted in its fill.
- A destination can be a person's picture instead of a glyph (an app's Profile, the reader's own avatar): `Tab(…).avatar(DestinationAvatar(url:name:loading:))` in the bottom bar and `SidebarNavItem(avatar:)` in the sidebar (expanded, collapsed rail and `SidebarRail`). It is Bloom's `Avatar`, round and the same size as the glyph (20 in the glass bar, 24 in the bare one, 18/22/24 for the sidebar row sizes). With no `url` it shows the initial of `name`, with neither Bloom's empty avatar, and while `loading` a skeleton circle. A selected avatar looks the same: the row's fill or the tab's pill shows the selection, as for any glyph. Works on the web and Android, and the spec lists `avatar` among `Tab`'s modifiers. A tab with `icon: "avatar"` alone now draws Bloom's empty avatar, not a flat disc.
- A screen's top toolbar in a `Dialog` ends with the dialog's close, as a sheet's does: the dialog gives it when it opens and to a screen that comes in while it is open. In a dialog or a sheet the toolbar is the dialog's 56 nav row, with Back and a title as without. Web.
- `TopToolbar(…).titleDisplay(.large)` draws the large title (32 on 38, bold, in the display face) and its second line as the screen's first row, under the bar, and the bar's title, its second level, fades in as the large one scrolls under it. SwiftUI's large title on iOS; Android keeps the title in the row for now.
- `TopToolbar(…).onBack(action)` with an action the program computes shows Back only while there is one, rather than a Back that does nothing. Web.
- `SettingsValue(text)` is drawn on the DOM and on Android (Bloom's `SettingsValueField`): a settings row's value in a 32 tall field on the popover's fill, 202 wide (180 in the narrow layout), corner 10, its text one line, muted while `.muted(true)` (a value not set yet), `.icon` a 20 glyph before it. A build that used it was refused (B0960).
- `Slider(value, title)` is drawn on the DOM and on Android, as Bloom's `slider/Slider.tsx` draws it: the title over a 32 tall track, a 6 rail in the surface colour with the accent's fill to the thumb, a 20 thumb with its dot, and the value in a chip over the thumb (`.showsValue(false)` hides it). `.bounds(min, max)`, `.step`, `.keyboardStep`, `.size`, `.tint`, `.thickness`, `.thumbSize`, `.fillTint`, `.trackTint`, `.thumbTint`, `.disabled`, `.label`, `.valueFormat { v in … }` (the chip's and a screen reader's words) and `.onCommit { v in … }` (where a drag comes to rest; a key and TalkBack's adjustment commit at once). On the web the thumb is a `slider` the arrow keys, Page Up/Down, Home and End move; on Android a tap sets it, a horizontal drag moves it (a vertical swipe still scrolls) and TalkBack reads its range and value. A web or Android build that used it was refused (B0960); `RangeSlider` still is.
- The DOM draws `.animation(motion)`, `.animatesColors()` and `.delay()` as browser transitions: a change of the view's opacity, offset and rotation (and, with `.animatesColors()`, of its fill, border, outline and text colour: Tailwind's `transition-colors`, a hover wash) plays over the motion token's length and curve, on the compositor where the property allows it. A spring (`select`, `expand`) is its closed form sampled into `linear()`, the numbers native plays. `.animation` is a scope in inherited CSS custom properties, so an `.animatesColors()` view inside it plays with it; with a value (`.animation(.fade, x)`) only a change of that value plays. A theme switch is at once, and `prefers-reduced-motion` plays none. `.transition`, `.keyframes`, `.repeatForever`, `.phases` and `.matchedGeometry` are still not drawn.
- `Card(…).pinned()`: a panel as a card, on the DOM. The page's fill, 24 round, 12 from the window's edge (`--bl-panel-fill`, `--bl-panel-radius`
  and `--bl-panel-gap`, which Gemies' shell reads too), whose frame stays put behind its content while the page scrolls over it (a sticky layer of
  the window's height with no room in the flow, and over the content a veil: the frame's own rounded shape as a hole in the page's colour, so what scrolls
  past it is cut by the curve at any scroll). `.pinned(false)` is the same
  panel as a plain box, for a bounded panel. BloomUI's `AppShell(presentation: .framed)` draws `main`, `context` and each panel of a Deck with it. A
  card on Android is its box: `.pinned()` is dropped.
- Gemies' shell pane is that same pinned panel (`card-frame.ts`): its own pair of fixed pseudo-elements for the frame is deleted, so one frame draws every shell's card.
- `.corner(.concentric)` on the DOM: the corners of the shape the view sits in, less the padding and borders between them (Apple's concentric geometry, the kit's `resolveConcentricCorners`, held to it by a test). The geometry is the views' declared `.corner`, `.padding` and `.border`, recorded as they are set; nothing is measured. Before, the token wrote an invalid `border-radius` and the view had square corners.
- The DOM draws `DatePicker($day)` and `TimeField($time)`, as Bloom's web pickers do: the neutral outline trigger opens one month in the anchored panel (the chosen day on the primary's subtle pill, the chevrons, the weekday row) with the pending day's editable `DD/MM/YYYY` chip and Cancel / Apply, the day set on Apply; the time field is the chip's 104 × 38 field with its own draft, a forgiving reading (`9`, `930`, `9pm`), the arrows by `.step` and `.bounds`, the value always `"HH:mm"` and `.hourFormat("12h")` drawing `2:30 PM`. `.bounds`, `.unavailable`, `.weekStart`, `.locale`, `.placeholder`, `.presented` and `.labels` are the picker's own. A web build that used them was refused (B0960).
- Android draws `TimeField($time)` (it was refused by the Compose backend): the same chip-shaped field beside `DatePicker`, its draft committed on leaving it or on Done, the hardware arrows by `.step`, `.bounds` as `min` / `max`, `.hourFormat("12h")` and `.size(.sm)`.
- BloomUI's `Deck` (ADR 0009): several different panels side by side, each a card of the shared frame with its own screen, scroller and soft edge, in a row
  that scrolls along itself (the document has no vertical bar). The panels share the room that is left up to the widest (a panel that was resized keeps its
  width), `DeckState` holds them (their order, widths and histories, the active one) and saves them under a key. The DOM nodes `DeckRow`, `DeckPanel`,
  `DeckSeparator` (`role="separator"`, a drag or the arrow keys resize the panel before it, within its range) and `DeckHandle` (a drag moves a panel while the
  others make way, or the arrow keys, Home and End; announced through a live region) and their modifiers (`.panelId`, `.panelWidth`, `.panelGrow`,
- A top toolbar drawn in a Deck's panel carries the panel's controls (`deckPanelActions`: its grip and its settings menu) at the end of its actions.
- `AppShell(deck:)`: a Deck takes the place of `main` from `lg`, in the room beside the sidebar, which keeps its width; below `lg` there is no Deck.
- `Tabs` is a row that scrolls along itself when it does not fit: no bar, its ends fade where there is more (a scroll-driven mask), and the chosen tab is
  brought into view when it changes.
- A scroll region is never larger than its cell (`.bl-scroll { max-width: 100% }`): a ZStack's centred cell gave a scroller the width of its longest row.
- A sticky panel card (`Card.pinned().sticky()`) is held its gap from the window's edge, as its frame is.
- A bounded `AppShell` (a Deck, a split) is as tall as the window whatever holds it (its root is `app-shell-bounded`: `100dvh`), and the page-level rules that tell a bounded shell from a document-flow page (`html:not(:has(#root > .bl-fill-h))`, 35 of them) take that root as a bounded one too: an app that puts its own stacks around the shell no longer gets its Deck panels sized to their content. A side column (the sidebar) is never taller than the window and scrolls inside itself.
- A Deck panel comes in from nothing (its size is a custom property the sheet reads: `@starting-style`, 380 ms) and goes out to nothing (the row keeps an inert picture of it while it narrows and fades); a resize by a key moves the panel the same way; reduced motion has none of it. A new panel is revealed once its size is reached.
- A `View?` prop read by `if let x = x` in a view's function is read once (DOM): a view is built each time its prop is read, and the one built for the test and never drawn kept its navigators and effects alive. `AppShell(deck:)` needs `scroll: .bounded`. A Deck draws each screen of a panel in the navigation core's `NavigationPanel` (a history of its own, saved with the panel); `@Environment(\.pathname)` is the active panel's.
- `AppShell(contextFramed:)`: the context panel is a column on the page's own fill (no card) by default, as Mention's right rail is; `true` draws it as a card like the main panel. `AppShell(footer:)`: a view at the foot of the main panel at every width (held at the window's bottom in the document, the foot of the panel in a bounded shell), for what the signed-out reader sees under the screen.
- `SVGIcon("M…", "0 0 24 24")`: a vector mark (a brand, a logo) of path data in a view box, filled with the foreground (`.foreground(…)` tints it), as large as its frame (the box's own shape: `.frame(height:)` gives it its width). DOM (`<svg>`) and Android (a `Canvas`).
- `DeckState.snapshot()`, `onSave` and `apply(_:)`: the Deck as plain data, handed to the app on every save, and a snapshot from elsewhere taken in (the app's sync does the transport).

- A Deck's engagement panel, as Mention's original has it: `DeckState.openSplit(host:path:)` / `closeSplit` / `closeSplits` and `@Environment(\.deckOpenSplit)`: a screen (a post's likes) opens under a panel's own, in a card of its own that shares the column with it (the gap, a handle in the gap: `DeckPart`, `DeckPartSeparator`), and closes the same way; it is not saved. The gear of a panel opens its settings dialog (Allow resizing, Appearance, Reset, Remove, and the app's own rows). The handles are the original's: 20 across, a grip that shows on hover.
- The DOM draws `ErrorBoundary`: the content, or a fallback in its place when the content throws while it is drawn or when a part of it is drawn again (a branch, a binding, an effect). `context.retry()` draws the content anew (a remount, with a retry count), a changed `.resetKey` retries a failed boundary, `.onError` tells the app once per failure, `.fallback` is a view or a closure of the error, and the default fallback has a title, a message and a retry button (`.title`, `.message`, `.retryLabel`). A computation under a boundary reports its error to it (`root(…, catcher)` in the runtime).
- The DOM draws `Field` (its label naming the control, the description or the error as an alert, `.required`, `.multiple`),
  `Label`, `Picker` (the select's pill with a placeholder, four sizes, disabled options, `.presented`), `RadioGroup` (radio
  rows, cards, chips and swatches, one tab stop moved by the arrows), `Table` (the header's column tracks as one grid with
  each row a subgrid, `.width`, `.share`, `.minWidth`, `.align`, `.sort`, `.emptyState`, `.selected`, and `Table.minWidth`
  scrolling it sideways), `Breadcrumb` and `BreadcrumbItem` (a `nav` and its list, links, presses, the current page,
  `.collapses` folding the earliest ancestors into a `…` list, `.separatorView`) and `Fill`. A listbox option can be
  disabled.
- The DOM renderer draws `Grid` (Kotlin's `ResponsiveGrid`): equal columns, as many as fit at least `.minCellWidth` (320) wide and
  `.spacing` (16) apart, at most `.columns` (2) and never more than it has cells, one full-width column on a narrower window, and
  `.stretchItems()` drawing each cell at its row's height. `.flow(.columns)` is still B0960 there.
- A button's `.stopPropagation()` on the DOM: its click never reaches a pressable around it (a row's `.onPress`), with or without a
  press of its own.
- `HoverCard(trigger) { card }` on the DOM, converted from Bloom's web `HoverCard` (`hover-card.ts`): the card opens after the pointer rests on the
  trigger for `.openDelay` (400 ms) or keyboard focus (`:focus-visible`) reaches it, stays while the pointer is over the trigger or the card for
  `.closeDelay` (150 ms), and closes on Escape, a press outside or on the trigger, a scroll outside it, a resize, a route change and when the view goes
  away. One card is open at a time. It is placed once, as it opens, below the trigger (above when it does not fit, clamped 8px inside the viewport; a
  card above hangs from its bottom edge), out of flow, as a non-modal `dialog` on the menus' own panel: no layer over the page, no `inert`, no lock on
  the body, so the page keeps its scroll, clicks and focus in the document, a Deck panel and a compact shell. The card is built when it opens and
  disposed after its exit. Touch pointers and devices with no hover open nothing; Kotlin and Swift draw the trigger alone.
- `UserHoverCard(displayName, options)` on the DOM: the profile card (avatar, name and handle, bio, stat tiles, action, badge, footer, cover) with a
  skeleton in the card's own geometry while it loads.
- `ActivityHeatmap(days)` on the DOM, converted from Bloom's React heatmap: weeks as columns of seven rounded cells coloured by the thresholds a day's count
  meets (primary at four opacity steps by default), all dates in UTC and the grid ending on `.endDate` (or the latest day of its data), with `.days`,
  `.cellSize`, `.spacing`, `.weekStart`, `.levels`, `.colorScale`, `.emptyTint`, `.labels` and `.onPressDay`.
- The DOM draws `.link(href)` on a stack or a text: a real `<a href>` around the view that takes no room (`display: contents`), so the browser shows the address, opens it in a tab on a middle click or a held modifier key, copies it from its menu, and Tab and Enter reach it. An address with a scheme (`https:`) opens in a tab of its own, and a text is Bloom's inline link (the primary ink, underlined, replaced by its `.foreground()`). The view's own `.onPress` takes a plain click or Enter in place of the opening (an app's own route push) and the browser keeps every other click; `none` is no link. `NavigationLink(route)` stays the way to link to a screen of the app.
- DOM `Markdown`: every code block has a copy button (the React kit's `CodeBlock` had one): the block's code to the clipboard, the check and "Copied" for a moment, the language label on the start side. The words are English, like the rest of the DOM runtime's own words.
- Web sheets can open from the matching glass control in their view's namespace and return to it on dismissal. The live sheet keeps its interactive content, honours reduced motion and reverses an interrupted transition.
- DOM views support aspect ratios on media and letter spacing and casing on text.
- The DOM runtime draws `StatBar`, `SplitBar`, `Sparkline` and `CappedChipRow`, as the Kotlin runtime and
  the React components do: a progressbar named by its label, an SVG trend line of the same monotone curve,
  and a wrapping row of pills held to `.lines` (two by default) whose hidden pills leave the flow and the
  accessibility tree behind a "+N" pill, re-fitted when the row resizes or its pills change.
- The DOM draws `MeterRing(value, max)` / `ProgressRing`: the share as an arc of a ring, `.size` across and `.thickness` its stroke, the accent's arc from the top over the neutral ring (`.tint`, `.trackTint`, `.backdrop`, `.cap`), a progressbar read as a share (`.valueText`, `.decorative()`), as Bloom's `MeterRing` draws it. A web build that used it was refused (B0960).
- `Observable.$get(field)`: a field read the DOM runtime tracks where it runs (the computation around it draws again on the field's `$set`); bloomc emits it for a model read outside a view's `$observed`.
- A DOM view can handle a long press separately from a tap. Overlay stacks centre their children by default, as they do in the native renderers.
- DOM: no flash of the wrong theme at load, and the browser's chrome follows the page. The app root view's own colour (`.colorPreset`, `.seed`,
  `.colorScope`, never a screen's claim) is saved in `localStorage` (`bloom.page-theme`: the page's background and text in both schemes); the entry
  `<head>` of `bloom build web` and `bloom dev web` paints it as `#bloom-prepaint`, after the stylesheet, before any script runs, and the runtime removes it
  when the app's first frame is drawn. An app that names no colour for the page forgets what an older version saved. The page also writes
  `<meta name="theme-color">` (one per system scheme with a `media` query, so a system switch follows with no script; one for a scheme the app chose),
  as Bloom's React host does. The first visit of a browser still shows the stylesheet's default until the app runs (see ADR 0011).
- DOM: `.bottomToolbar(view, { foot: "bleed" })` (the bar pads its own foot, as Android's host reads it) and `{ scope: "panel" }` (the bar belongs to a panel around its whole stack of screens, not to one screen: an app shell's sign-in banner). A panel's bar is held by the page's own rule (the last row of the host's grid over the screen when bounded, `sticky` at the window's foot in the document) and its scroller keeps the original's 16 of clearance past it. `AppShell(footer:)` is this one toolbar in every layout.
- The DOM runtime draws `IconCircle` (the glyph on the primary-subtle disc, 64 across, 52 at `.lg`, a caller's
  `.frame` sizing it), `ButtonGroup` (buttons in one capsule of glass 36 high, 44 in a top toolbar, a hairline between
  the segments; `.axis`, `.dividers`, `.separated` and `.size`) and `ListItem` (Bloom's list row as the Kotlin runtime
  draws it: `.prefix`, `.content`, `.supporting`, `.supportingLines`, `.trailing`, `.density`, `.compactPadding`,
  `.active`, `.disabled`, `.label` and `.onPress`, a button named by its title when it has a press). They were B0960.
  Their CSS is in a page only when it draws them.
- The DOM renderer presents controlled sheets and bottom sheets with their declared content and accessible label. Closing or unmounting a modal releases its anchored menus and restores the opener.
- The DOM runtime draws the modifiers Mention's web build found missing, each a B0960 before: `.underline()`,
  `.strikethrough()` and `.italic()` on a text (the lines together draw both), `.textShadow`, `.horizontalSpacing`
  and `.verticalSpacing` (a wrapping stack's two gaps), `.position({ top:, leading: … })` (out of the flow, from the
  parent stack, `leading` and `trailing` following the writing direction, `-sm` pulling past the edge), `.cursor`,
  `.pressFade(n)` (the view's own press at that opacity while pressed, in CSS), `.inverted()` on a button, and
  `.onDoubleTap`, which holds a `.onPress` on the same view back for the 300 ms double-tap window so the two are one
  gesture, as on Android.
- `.scrollLinked(over:scale:x:y:opacity:anchor:)` on the DOM is a scroll-driven animation (`animation-timeline:
  scroll(nearest)`): off the main thread, with no scroll position read. A browser without scroll timelines leaves
  the view at the identity. The CSS of `.pressFade`, `.inverted` and `.scrollLinked` is in a page only when it
  draws them.
- `titleReveal(.onDock)` is drawn on the DOM: the toolbar's title (a profile's name by Back) is hidden at rest and revealed by the same scroll timeline that fuses the toolbar with the row its list pins, so it arrives as the toolbar becomes the row's surface. A screen with nothing pinned keeps its title.
- `$unwrapped(value)`: the getter an `if let`'s name reads on the DOM, the value while there is one and the last one once it is none.
- The DOM runtime draws `Video(url:poster:)` and `Video(player:)` and the pool under the standard library's `VideoPlayer`
  (`@oxy.so/bloom-language/video-view`: `videoAttach`, `videoPlay`, `videoPause`, `videoSeek`). The players are `<video>`
  elements and the pool keeps one decoding by default, as Kotlin's and the React path's do: a player that starts takes the
  decoder of the one that played least recently, which keeps its position. `.muted()`, `.loops()`, `.autoplay()` (plays while
  at least 60% of it is on screen, pauses off it: an observer, nothing measured), `.contentFit`, `.videoGravity`,
  `.controls`, `.nativeControls`, `.allowsPictureInPicture` and `.poster` were B0960 or a build error. Its CSS is in a page only
  when it draws one. The HLS (`.m3u8`) source plays where the browser plays it itself.
- `.when(condition) { v in v.… }` on the DOM: the declarative width condition the shell needs. A breakpoint
  (`.sm` to `.2xl`: the window is at least that wide) is CSS and no script: the variant's values are custom
  properties on the view with a class for each, and the generated stylesheet has one rule per breakpoint and
  property in a media query (`!important`, so it outranks the chain's inline value), in a part a page keeps only when
  it draws a variant and names the breakpoint. The app's own boolean and `.web` hold as the view renders (the values
  are its own styles while they do, a getter is followed); `.native`, `.ios` and `.android` never hold. A variant can
  change `hidden`, `frame`, `padding`, `margin`, the spacings, `flex`, `grow`, `shrink`, `basis`, `align`, `justify`,
  `alignSelf`, `wrap`, `axis`, `position`, `zIndex`, `opacity`, `corner`, `foreground` and `background`;
  `v.hidden(false)` shows a view the chain hid, as the flex box every stack is.
- The DOM's navigator reads a catch-all route (`*rest`: the rest of the path as a list, tried after the other routes of its rank) and draws `Redirect(to:)` (`$redirect`: nothing drawn, the route the path names put in place of the screen in front).
- `.flex(2)` (`.flex(share)`): a weight in the view's stack, twice the share of the room left a `.flex(1)` sibling takes, on the DOM (`flex: 2`) and Android (`Modifier.weight(2f)` in a row or column; none outside one, or at 0). The checker takes a number written out or computed beside the flex tokens; a number used to be refused (B0502) and Android reported any `.flex` other than a token as uncovered.
- `FollowButton($following, { label:, followingLabel:, accessibilityLabel:, accessibilityHint:, disabled: })` draws on the DOM
  (was B0960): a switch on the app's own button, `subtle` and `support` at `sm` by default, its two labels in one cell so it never
  jumps, the shown one sliding in 8 and fading over 180 ms (none under reduced motion), the pressed paint while following. Its
  press writes the binding's opposite and never reaches a pressable around it; loading or disabled, it takes none. As Android's.
- BloomUI's `FormSkeleton(count:)` (`import SettingsDialog`): a settings form's placeholder while it is read, label lines over their fields (the second an area), instead of a spinner.
- `.frame(maxWidth: "4/5")` and `"80%"` (and a fractional `minWidth`, `maxHeight`, `minHeight`): a bound that is a share of what the parent offers, the view hugging its content up to it (a chat bubble); Android and the DOM.
- The media viewer on the DOM (`.fullScreenCover($open, Gallery(items))`) grows out of the picture that was pressed and shrinks back into it, as the kit's `ZoomableMediaGallery` did with `measureThumb` and `hiddenThumbIndex`: the view the cover is chained on is searched for the page's thumbnail (an `Image` of its `previewUri`, else of its `uri`), measured once as the flight starts, and the viewer's picture, laid out where it lands, is moved and scaled onto it (transform only) and clipped to it as the thumbnail crops it (`cover`), at the gallery's corner (`.mediaCorner(.full)` a circle all the way), then grows uncropped to its place over 300 ms on a cubic ease-out while the backdrop fades in. The thumbnail is hidden while the viewer stands in for it. Every close (a tap, a drag, Escape, the binding) flies over 280 ms on a cubic ease-in to where the current page's thumbnail is then (another after a swipe, or moved), or shrinks and fades at the centre with none on screen; a drag follows the finger and the close starts where it leaves it. Under `prefers-reduced-motion` it only fades (200 ms). Nothing changes in an app: a `Gallery` presented from its thumbnails (a post's pictures, a profile's avatar) flies from them.
- `.drag` and `.onDragEnded` are also told where the finger went down, from the view's top leading corner (`d.startX`, `d.startY`, SwiftUI's `startLocation`), on the DOM and Android: a stroke drawn with a finger is that point plus the distance.
- `.pinch` and `.onPinchEnded` are also told the two fingers' turn since the pinch began (`p.rotation`, degrees, clockwise, counting on past half a circle), on the DOM (from the pointers' angle, step by step) and Android (`calculateRotation`); a trackpad's pinch never turns. A sticker is moved, sized and turned with the same two fingers.
- `.onShake { … }`: the device shaken while the view is drawn, past 2.5 g once a second at most; Android's accelerometer and the browser's `devicemotion`, each listened to only while the view is drawn.
- `.scale(…)` takes a factor the view computes as it renders, as `.rotation` and `.offset` take theirs (`.scale(sticker.scale)`, SwiftUI's `.scaleEffect(s)`); the DOM and Android runtimes already drew a number.
- `.drag { d in … }` (`.drag(.horizontal) { … }`, `.drag(.vertical) { … }`) and `.onDragEnded { d in … }`, `.pinch { p in … }` and `.onPinchEnded { p in … }` on any view, on the DOM and Android: a drag is told how far the finger has gone since it went down and how fast (`(x, y, velocityX, velocityY)`, px or dp, a second over the last 100 ms), along one axis with the other left to the scroll (`touch-action`), past the touch slop, its closing click never the view's press; a pinch its spread as a factor and its speed (`(scale, velocity)`), a trackpad's Ctrl-wheel pinch on the web too. Pointer Events on the DOM (`gestures.ts`), Compose's touch slop, `VelocityTracker` and `calculateZoom` on Android (`bloomDrag`, `bloomPinch`). Both were spec entries no backend drew (Android passed them to the node as parameters it does not have).
- `.onDoubleTap { point in … }` is given where the second tap was, from the view's top leading corner (`onDoubleTapAt` on Android), beside the view's press or alone.
- The glass material moves only when asked (`glass-motion.ts`, `docs/glass-material.md`): on Chromium an island's rim bends what is behind
  it (a displacement map baked once per island size, added to the frost); while a glass control is pressed a soft light sits under the
  finger; a strip of light crosses an island once when it is pressed or appears in a toolbar; while the page scrolls the frost is the
  moving filter (half the blur, no lens) and at rest the material is identical. Reduced motion, less transparency, more contrast, forced
  colours and modest devices keep the plain glass.
- `Grid { … }.fixedColumns(n)`: exactly `n` equal columns across the grid's whole width, whatever the width and however many cells, so one or two cells keep their share and the rest of the row stays empty instead of stretching (a sidebar's three pinned tiles). The DOM draws `repeat(n, minmax(0, 1fr))` with `.spacing` between tracks and rows; Android's `Grid` takes `fixedColumns` and lays out `n` equal cells. Without it a grid stays responsive (`.columns`, `.minCellWidth`).
- BloomUI's `HeartBurst(trigger:)` (MediaParts): the heart a double tap on a video likes it with. It bursts in past its size and
  settles, holds, then rises and fades, each time `trigger` takes a new count: three keyframe tracks (scale, opacity, rise) on the
  compositor, invisible between bursts, with no touches and hidden from assistive technology.
- `.help("…")` on any view (SwiftUI's `.help`), on the DOM and Android: what the view does, in a tooltip and as its description. The DOM shows the bubble after the pointer rests 500 ms or at once for the keyboard's focus (never for a touch), hides it on leave, press, blur and Escape, keeps it in the top layer (`popover="manual"`) and describes the view with it (`aria-describedby`, `help.ts`); Android shows it while a finger holds the view past the long-press time, the hold never pressing the view, and says it as the view's state description (`bloomHelp`, `Help.kt`).
- `.hitSlop` on the DOM: a press that reaches `sm`, `md`, `lg`, `none` or an exact slop past the view, per
  physical side, on a pseudo-element (`.bl-hit::after`), so layout and paint are untouched. It was B0960.
- On Android `.hitSlop` no longer emits a `hitSlop = Tokens.lg` argument the runtime does not have: Compose widens
  every press to 48 dp around its view (a minimum touch target that moves no layout), which is what a slop of the
  control scale asks for. Compose reads `touchBoundsExpansion` for a stylus only, so a press reaches no further
  than that; a view that needs more is padded. Documented on the modifier.
- iOS draws the colour modifiers. `.colorPreset`, `.seed`, `.secondarySeed`, `.tertiarySeed`, `.colorVariant`, `.contrast` and `.colorScope` were emitted as `.bloomColorPreset(…)` and the
  rest, calls BloomUI did not have (the generated Swift did not compile). The Swift backend now writes them as one `.bloomColorScope(preset:seed:secondarySeed:tertiarySeed:variant:contrast:scheme:)`
  whatever order they are written in, and BloomUI's `bloomColorScope` is the scope: the recipe in scope (`BloomRecipe`, published by `BloomThemeProvider` too) tuned by what the view says,
  solved by the engine (`BloomTheme.fromSeed` with the variant, the contrast and the accents; a tuned preset is its seed's recipe, as on the DOM and Android), and the scheme in the environment.
  `Appearance` is in BloomUI as well. Covered by the Swift emitter golden `color_recipe` and `ColorScopeTests`; not run on Xcode (CI's `simulator` job is the check).
- The DOM runtime's `TextField($text, label)`, `SecureField($text, label)` and `Search($text)`:
  Bloom's text field and search without React. The fill, the resting outline and the inset ring
  are painted per surface from Bloom's palette. The input carries react-native-web's attributes
  and keys: Enter submits, then leaves the field. `.placeholder`, `.invalid`, `.disabled`,
  `.editable`, `.size`, `.icon`, `.trailingIcon`, `.prefix`, `.suffix`, a secure field's
  `.revealable()` eye, `.keyboard`, `.inputMode`, `.contentType`, `.submitLabel`, `.onSubmit`,
  `.autocapitalize`, `.autocorrect`, `.maxLength`, `.autoFocus` and `.focused` are drawn, and so is
  a search's clear button (`.onClearText`). Its stylesheet is kept only on a page that draws one.

- A multiline draft uses a native HTML textarea, keeps keyboard focus on a newline and preserves an IME composition while surrounding application state changes.
- A shell is a view that takes its page as content, SwiftUI's way: `AppLayout { content }` in a
  `.bloom` shell (`AppLayout(content)` in TS) draws Bloom's `AppShell` where the view is placed,
  the page drawn as a screen in the panel that holds the navigator, Back the shell's own
  (`AppLayout.onBack`). A page says which panel fills the row while it is in front with
  `.expandedPanel(.main)` (Bloom's `panelLayout.expandedPanel`), from any node, as `.title` rises.
- `AppLayout` takes `.drawer(.overlay | .reveal)`, `.gutter(space)`, `.panelGap(space)` and
  `.reserveBottomBarSpace()`; a `Panel` takes `.sticky()`, `.hideBelow(breakpoint or points)`,
  `.panelAppearance(.solid | .plain)`, `.panelChrome(.elevated | .border | .none)` and
  `.bottomToolbar { … }` (Bloom's panel `bottomBar`), and its widths take points (`.width(620)`).
- `Sidebar` takes `.contentAlignment(.start | .center)` and a bottom toolbar drawn from whether it is
  folded to its icons: `.bottomToolbar { collapsed in … }` (`.bottomToolbar((collapsed) => …)` in TS), Bloom's
  `bottomToolbar({ collapsed })`. `.bottomToolbar { … }` without the parameter is a view, as before. As an
  `AppLayout`'s `.sidebar(Sidebar()…)`, Bloom's `AppShell` draws it as the sidebar, and below the
  sidebar's breakpoint as the rail and the drawer, its rows still the destinations'.
- `.aliaLight(corner?, paused?)`: Alia's light round a view, a universal paint modifier (its `corner` token is the
  outline's radius, `full` a pill; `paused` rests the light). The DOM runtime draws it (`m$aliaLight`,
  `src/dom/alia-light.ts`); the React host draws the view as it is.
- `Button.decoration(view)` paints a noninteractive view behind the button label on the DOM, React, Compose and SwiftUI renderers. The decoration takes the button's bounds and follows its material without increasing the control's layout or touch target.
- Call screens can draw the caller's portrait and the call backdrop through the `avatarSlot` and `backdrop` slots.
- Voice interfaces can use the shared on-error foreground colour, 135-degree turn, 31-point icon size and 422-point frame width.
- `BottomSheet` has `.presentationCornerRadius(_:)` and `.bleed()` in the language (the spec, its reference and the DOM
  runtime draw them; the React path ignores them). The DOM runtime exports `m$presentationCornerRadius` and `m$bleed`.
- On the DOM a ZStack's child with `.frame(maxWidth: .full, maxHeight: .full)` fills it, a stack with a `Spacer` fills the
  ZStack along its axis, and `.clipped()` clips any view.
- `colorMix(a, b, by)` in the DOM runtime (`@oxy.so/bloom-language/dom`), what `Color(mix:with:by:)` compiles to: a CSS
  `color-mix(in srgb, …)` of two colours, a role kept as its theme variable so the mix follows the scheme; the fraction is
  clamped to 0 to 1.
- `colorPair(light, dark)` in the DOM runtime (`@oxy.so/bloom-language/dom`), what `Color(light:dark:)` compiles to: a CSS
  `light-dark()` of two colours, a role kept as its theme variable.
- The rest of Bloom's colour recipe is in the language, on the DOM and Android: `.secondarySeed("#rrggbb")` and `.tertiarySeed("#rrggbb")` pin an accent
  family to a brand colour (a blue brand with a yellow secondary), `.colorVariant(.expressive)` picks the engine's scheme variant (`vivid`, `vibrant`,
  `expressive`, `tonalSpot`, `neutral`, `monochrome`) and `.contrast(0.5)` its contrast level (-1 to 1). They tune the view's `.colorPreset` or
  `.seed` (a preset that is tuned is its seed's recipe), or, on a view that names neither, the colour in scope, and a screen's claim carries them to
  its panel and the shell like the colour itself. iOS does not draw `.colorPreset`, `.seed` or these yet (see ADR 0011).
- Colours of the language: `vivid` (the brand at full strength) and `onVivid`, `secondaryText` and `tertiaryText` (the text that reads on the secondary and tertiary
  tints), from the engine's roles on the DOM and Android. The translucent `*Subtle` tints wait for `.opacity` over a translucent role to agree between hosts (ADR 0011).
- `DeferredAfter({ after, fallback, children })` (`/core`): React's `Suspense` that also waits for
  `after()`'s promise to settle (a rejection too), calling `after` once per mount. What bloomc
  emits for `Deferred(after:)`; a module of its own, so `lazy-view` on an app's boot path does not carry it. (Its code already shipped in 2.15.0, whose notes left it out.)
- The document's head, set by the view while it is drawn (DOM): `.documentTitle`, `.documentMeta` (Open Graph's names are `property`), `.documentLink` (`canonical`, `alternate`, `manifest`…), `.documentLanguage` and `.documentStructuredData` (a JSON-LD script). The newest claim shows; when a view goes away the claim under it, or the head as `App(...)` wrote it, comes back; the tags a claim makes are removed with it. See [the document's head](../docs/document-head.md).
- The DOM runtime (`@oxy.so/bloom-language/dom`) exports `Avatar`, `AgentAvatar`, `Badge`, `Chip`, `EmptyState`,
  `Skeleton`, `SkeletonGroup`, `Card`, `Image`, `MessageBubble`, `TypingBubble`, `Markdown`, `VirtualList`,
  `Submenu` and `ChatComposer`, and the modifiers they take. `generate:dom` also bundles Bloom's Markdown
  parsers (`markdown-parser.generated.js`) and `scripts/generate-agent-portraits.mjs` writes the DOM's copy of
  the agent portraits (`agent-portraits.generated.ts`).
- `.restorationKey("feed")` on the DOM (it was ignored), now also on `ScrollArea`, `ScrollView` and `SuggestionStack` beside `VirtualList`: a scroller inside the page goes back where the person left it after a push and Back, Forward, and a reload. The navigator saves each keyed scroller once when it leaves (into its history entry's state and `sessionStorage`), and a scroller drawn under an entry that holds an offset goes there as soon as its content is tall enough (told by `ResizeObserver`, never polled; it yields to a wheel, a touch or a key). Nothing is written while scrolling, and a page that never calls the modifier carries none of the code. The document's own scroll stays the browser's. See [scroll restoration](../docs/web-scroll-restoration.md).
- `toast(…)` on the DOM runtime (`$toast`, `src/dom/toast.ts`), with the same call and semantics as Kotlin's: the callable and `toast.success`, `.error`, `.warning`, `.info`, `.loading`, `type:`, `description:`, `duration:` (3000 ms; none for `loading`), an `id:` that replaces the toast on screen, `dismissible:`, and `toast.dismiss(id)`. One labelled live region (`aria-live="polite"`) made by the first call; an `error` toast is `role="alert"`, the others `role="status"`; a stack of the last three (the ones behind are the front toast's height in one grid cell, 8px higher each); timers that pause on hover and focus; close button, Escape and a touch swipe; reduced motion; above the safe area and, with CSS anchor positioning, above the tab bar or the composer; above every surface, a modal's too. The rules are a `/*needs:bl-toast*/` part and the code is tree-shaken out of a page that never calls `toast`. See [toast on the web](../docs/web-toast.md).
- `action:` with `onAction:`: a button on the toast that runs and takes the toast away, on the DOM and on Kotlin (`BloomToast.action`).
- DOM: a screen's top toolbar docks with the row pinned under it (`VirtualList.stickyIndices`, `.sticky(.top)`), with no wiring from the app, and
  linked to the scroll as the original `ToolbarDockProvider` is. While the row is still in the flow the toolbar floats, transparent, with its edge
  effect; over the row's last 12px before it is held, the toolbar becomes the row's surface (the surface fill, no blur or fade left between the two) and
  the two read as one block whose foot is the row's own edge. The pinned row carries a mark (`bl-dock-mark`) that is the subject of a CSS view timeline
  measured against the row's own scroller, and the toolbar's fill (`::after`) and edge effect (`::before`) are animated by it over the same range: `p`
  and `1 - p` at every frame, in both directions, on the compositor (opacity only), with no transition. The timeline is scoped to the screen, so the
  panels of a Deck never share one. Where the browser has no scroll timelines (Firefox) one `IntersectionObserver` on the mark sets `data-docked` instead
  (it flips 24px before the row is held; the fill comes in at once and leaves over 150 ms, none under reduced motion). `.presentation(.bar)`,
  `.navigation` and `.content` toolbars are left as they are. A pinned list row is always laid out (`content-visibility: visible`). Android already did
  this from the list's state, per frame.
- `.haptics(enabled)`: an environment value that says whether what is inside may vibrate
  (`false`: no haptic plays there, whatever the person's own setting; a view inside may say
  otherwise). React draws Bloom's `BloomHapticsProvider` around the view; the web, which has no
  haptic, ignores it.
- `.keyboardShortcut` on the DOM reads the kit's chord grammar (`chord.ts`, converted from `src/kbd/chord.ts`): the key may carry its modifiers (`"Mod+K"`), a space makes a sequence (`"g h"`, within a second), the key matches by the physical key where the layout types something else, a closure runs in place of the press (`.keyboardShortcut("j") { … }`, a key hook on any view), and `.scoped` makes it live only while the focus is inside the view. `Kbd("Mod+K")` draws a shortcut's hint on a pill as the platform writes it (`⌘K`, `Ctrl+K`), a pill for each step of a sequence.
- `.keyboardShortcut("k", .command, .textFields)`: a universal interaction modifier, a physical key that presses the view. The flags are `.command` (Cmd on Apple platforms, Ctrl elsewhere), `.control`, `.option`, `.shift` (held exactly) and `.textFields` and `.global` (live while a text field has the keys, and over a modal). On the DOM it is one capture-phase `keydown` listener on the document, added with the first shortcut and removed with the last; a key typed in a text field is the field's unless the shortcut says so; a page under a modal (`inert`) waits unless the shortcut is global; a disabled view takes none; it goes with its view; the handled key has its default prevented. A page with no shortcut carries none of it. The React renderer draws nothing for it (the method exists so a file that uses it does not throw). See [keyboard shortcuts and the command palette](../docs/keyboard-shortcuts-and-command-palette.md).
- `Command`, `CommandGroup` and `CommandItem` on the DOM (`src/dom/command.ts`): the command palette the spec already had for React, a Dialog with a combobox over a listbox, arrow, Home, End and Enter keys, a search over the label, subtitle and keywords (or the app's `.filter`), `.query`, `.placeholder`, `.emptyLabel`, a polite count of the matches, Escape and a press on the backdrop to close, and the command run after the palette has closed. Its rules are a `/*needs:bl-command*/` part of the stylesheet.
- `lazyView(load)` and `preload(view)` (`/core`): a React `lazy` component whose loader is
  memoised and shared with `preload`, its module's value drawn as a component when it is a Bloom
  view, and a failed load retried by the next one. What bloomc emits for `import lazy`; a module of its own, so a lazy boundary on an app's boot path brings only it. (Its code already shipped in 2.15.0, whose notes left it out.)
- `Composer($draft)` binds a message to the kit’s shared composer. Choose the chat or pill layout, set the maximum visible lines, and control whether the input grows with `.autoGrow(value)`.
- The translucent colours of the theme are language colours: `primarySubtle`, `secondarySubtle`, `tertiarySubtle`, `successSubtle`, `warningSubtle`, `errorSubtle` and
  `infoSubtle` (the 13% light / 24% dark tints behind a pill or a badge, the pair of `primaryText`, `successText`...).
- Fixed: `.opacity(token)` over a colour that is already translucent. The React host set the alpha (`withAlpha`: a 13% tint at 5% was 5%), where the DOM and CSS multiply it
  (0.65%); the host now multiplies (`withOpacity`), the same for an opaque colour. `list-paint.web.test.tsx` holds every role at every named opacity.
- The `page` colour (`.screenBackground(.page)`): the fill a screen is painted on, the theme's background in the light scheme and its card in the dark one (Bloom's first surface
  over the page; the `gemies` preset's dark page is `#203b19`, where its `background` is `#001200`). One rule for every app, as the original React app painted it. Android's `Colors.page`
  was already this rule (now `bloomPageFill()`, the member `page` of `Colors`); the DOM makes `--bloom-page` from the two in each colour scope and scheme, and `surfaceFill` falls back to it
  where no container published a fill, as it does on Android.
- Standalone DOM composers use the browser’s multiline editor with a height limit. The shared composer can also be configured with `.layout()`, `.maxLines()`, `.placeholder()` and `.onSubmit` directly in a view.
- `.role(.region)` (`'region'`): a landmark region, written as React Native's `role="region"` and the
  DOM's `role="region"`; Compose has no semantics role for it (the label still reads), and SwiftUI
  groups it as `accessibilityElement(children: .contain)`, as a `list` is. Mention's `<View role="region">`
  had no spelling.
- A frame's length may be any percentage of its parent from `"0%"` to `"100%"` (`.frame(width: "48%")`, React Native's `width: '48%'`), without a listed token for each: the closed `"80%"`, `"90%"` and `"31%"` are gone from the length set, and every percentage is checked by its value. Web and Android already drew any percentage.
- `ListItem(name).subtitle(handle)`: a person's line under their name (the kit's `ListPerson` `subtitle`), one line in the supporting type and colour, before the `.supporting` lines. Web, Android.
- `LiveAudioRoom` (the standard library's `LiveAudio`): a live audio room on a LiveKit server over WebRTC. `LiveAudioRoom.join(url, token:, cancellation:, onState:, onParticipants:, onSpeakers:, onError:)` joins with a token the app's backend mints, plays every other participant's audio, and tells the room's state (`.disconnected` once and last), who is in it and who is speaking; `setMicrophone(_:)` publishes or closes the microphone, asking for its permission first (`.on`, `.off`, `.denied`, `.blocked`, `.unavailable`); `leave()` ends it. On the web it runs on livekit-client 2.26.2, vendored (`runtime/web/src/vendor/livekit-client.min.js`, Apache-2.0) and loaded only when a room is joined. Android links no LiveKit client yet: a room there reports `onError` and ends.
- `Lottie(source)` draws on the web and Android (it was in the spec, drawn nowhere): a Lottie animation, Oxy's stickers, from a URL or
  the JSON itself, filling its box (square unless its frame says). It plays once (`.loop()`: again and again), at `.speed(…)`;
  `.paused(true)` and `.autoplay(false)` hold it; `.fallback(Image(still))` is drawn until the first frame is, where it cannot load and
  under reduced motion (then nothing is loaded); `.label(…)` names it, `.decorative()` hides it.
- It plays only while it is on screen, its screen is in front and the page or app is in the foreground; a held animation draws no frame.
  A source is fetched and parsed once for every `Lottie` of it.
- Web: lottie-web 5.13.0's light SVG player, vendored byte for byte from the devDependency (`runtime/web/src/vendor/lottie_light.min.js`,
  its MIT licence beside it; `bun run vendor:lottie [--check]` copies it) and fetched as a chunk of its own the first time a Lottie comes
  into sight (48 KB gzipped, none in the first load). One IntersectionObserver serves every Lottie; one out of sight for two seconds lets
  its player go and shows its still again; the last 24 decoded animations are kept by source.
- Android: Airbnb's lottie-compose 6.7.1 (a dependency of every app), paused off screen (`onVisibilityChanged`), behind another route and
  in the background; lottie's composition cache keeps each source.
- iOS: draws its fallback, still (lottie-ios is not linked yet).
- `.speed(_:)` is a new modifier; `Lottie` also takes `.autoplay(_:)`.
- `App(colorPreset: .blue)`: the app's own colour in `Package.bloom`, where the page and the launch screen can paint it before the app runs. The web page paints it on a browser's first
  visit before any script (its background and text in each scheme, in the same format the runtime saves for later visits, which win), the page's `theme-color` and the manifest's
  colours are the preset's (`themeColor:` still wins), and the Android splash is its page background, with night resources for the dark scheme (`splash:` wins). The token or the name
  (`.forestFire`, `"forest-fire"`); anything else is a diagnostic. The runtime's own `theme-color` replaces the manifest's once the app has a colour of its own.
- `.matchedGeometry(id, in: scope)` on the DOM marks the view a matched sheet unfolds: in a clear sheet (`.presentationBackground(.transparent)`) the view that shares the sheet's `glassID` id grows alone from the control's place (moved, scaled and clipped to it at its corner, a ring's circle easing to the card's corner) while the sheet's other views fade in around it, over the morph's 280 ms (220 ms back); the backdrop stays Bloom's one, over the whole window on its own fade. A story now opens out of its ring as its card.
- The shell's media dock (BloomUI's `MediaDock`, the original Mention Watch dock): a page hands its playing `VideoPlayer` to
  `MediaDock.shared.keep(…)`, and once its page is covered (or has scrolled the picture away) on a window with the context
  column, the same player plays on in the column's last item, under the widgets and held at the window's foot (sticky), with
  its title, author, expand (back to its page, where it is) and close; a narrow window has no dock and pauses it.
  `VideoPlayer.keepAlive(_:onSuperseded:)` keeps a player alive: never another player's decoder, outside the pool's bound, left
  playing by a covered screen, and told when another video starts with its sound. On the web the one `<video>` element moves to the
  latest view of its player (the same decoder, position and buffer) and slides there from where it was; on Android the next view
  of a kept player takes up its media3 player as it is.
- `Meter(value, total)` and `ProgressBar(value, total)` are drawn on the DOM and on Android (they were B0960 and a Kotlin build
  error): the bar alone, as wide as its room, with `.tint`, `.trackTint` (a role at an opacity too, `white/25`), `.thickness`,
  `.valueText` and `.decorative()`; the DOM also takes `.barCorner` and `.fillDuration`. A `StatBar`'s and a `SplitBar`'s colours
  take a role at an opacity too.
- The language's `AgentAvatar` is alive and painted on Kotlin and in the DOM: `{ preset, color, bodyColor, accessory }`
  are all read (it drew the preset's own blue and ignored the rest), it idles, `{ reactionKey, workingKey, idleKey,
  entranceKey, workingCycles }` play its clips, `.portrait()` and `.paused()` hold it still and `.interactive()` plays
  the reaction on a tap. The frames are baked from Bloom's own renderer (`scripts/generate-agent-avatars.mjs`).
- `AvatarGroup` takes gemies (`preset`, `color`, `bodyColor`, `accessory` on the app's member struct) and has the
  `.conversation` layout and `.motion` on Kotlin and in the DOM.
- `AgentAvatarSelection(character, $selected, label)` with `.size`, `.selecting`, `.revealOnHover` and `.onToggle`: the
  character that is also a checkbox, on Kotlin and in the DOM.
- A development Android build is its own app beside the release one: `<id>.dev` (`org.mention.app.dev`), so both install on one device and a development build never replaces the store's. A release build keeps the id as declared.
- `.menuStyle(.sheet)` on `Menu` and `SettingsSelect`: the bottom sheet, asked for by name (a third value of `menuStyle`).
  On Android a menu and a select open anchored to their control by default.
- `SuggestionStack` takes the app's own views for its greeting (`heading`), a card's cover (`summary`) and an open card
  (`detail`), over the app's own card type, and centres the folded deck between the bar and the footer while the keyboard
  is up.
- `SuggestionStack(cards, { greeting, subtitle, onSelect, onReadingChange })`: Bloom's welcome deck as a language node. On
  Android it unfolds with the page's scroll, snaps, opens on a press of its cover and hides the covered cards from touch
  and accessibility; the DOM does not draw it yet.
- Another address of the route in front keeps its screen: a `replace` with the same case is the same entry at its new address (the screen's values change in place, no new screen, no fade, no scroll jump, no history step), and a push of another address of a `@reuse` case is a new entry drawn by the same screen (Back gives the values before back, each entry keeps its scroll place). The stack hands each screen a live route whose values read the entry it shows. Android does the same with the entry's route as state.
- A navigation can choose how its screen changes: `push(route, transition:)` and `replace(route, transition:)` take a
  `NavigationTransition`, `.automatic` by default (Bloom's own change, as before) or `.sweep(from: SweepEdge)` (`.top`, `.bottom`,
  `.leading`, `.trailing`, or `.center`, a ring out of the pressed control). The sweep is Liquid Glass UI's (`sweepPage`, MIT): on the web
  the screen turns inside a view transition behind a WebGL band of colour that crosses it, the old screen cut to what is ahead of the band,
  with the reference's shader and numbers (`runtime/web/src/sweep.ts`, loaded on the first sweep); a press, a scroll or a key ends it, and
  nothing plays under reduced motion or without WebGL or view transitions. Android and iOS accept it and play their own push. Optional and
  never on by default: for the one step that changes everything, not every link (`docs/sweep-transition.md`).
- `.onVisible { visible in … }` (`.onVisible(0.6) { … }`) on any view, on the DOM and Android: told `true` once at least that share of the view (half by default) is on screen, inside the window and every scroller around it, and `false` once less of it is or it goes while it was. What impressions are counted from: the DOM shares one `IntersectionObserver` per threshold (`geometry.ts`), Android reads the view's bounds in the window clipped by its ancestors each time it moves (`bloomOnVisible`).
- `ProgressBar(value, max).onScrub { value in … }` (and `Meter`) makes the bar a control a finger moves, TikTok's and Reels'
  progress: a touch on it (its hit area reaches 14 above it and 8 below on the web; Compose's minimum touch target on Android; 14
  around on iOS) grows it two and a half times on the compositor and shows its knob, a drag previews the value under the finger, and
  the release gives the value where it came to rest; the arrow keys (the adjustable action on iOS) move it a twentieth of its length,
  five at most. A slider to a screen reader, and a press on it never reaches what is under it (the reel's tap). Web, Android, iOS.
- `.scrollEdge(.soft)`: Apple's soft scroll edge in the safe areas of both edges (the status bar and cutout, the gesture bar): the content goes to transparent there on a smoothstep, with no band, tint or line; it is the default of a top toolbar on a screen with `.topToolbarPlacement(.overlay)`. `.scrollEdge(.softToolbar)` fades over the toolbar instead.
- A segment of `Segmented` draws its option's `.leadingView(…)` before its label (the kit's `SegmentedControlItem` takes any children: a glyph), and `Option(…).iconOnly()` draws that view alone, the label then the segment's name for a screen reader: a file browser's type filter of glyphs. Web and Android.
- `Segmented($value, Option(a, "A"), Option(b, "B"))` draws on the DOM and Android: the kit's `SegmentedControl`. A full-pill track (`backgroundSecondary`, 4 of padding, 2 between) with the chosen segment on the card's colour (sliding under it over 200 ms on the DOM), a chosen label medium in the text's colour and the others regular in the secondary text; `GEOMETRY`'s rungs (`.size`: 16/6, 24/8, 28/10 by default, 36/12), `.style(.plain)` with no track or thumb, `.tabs()` announcing tabs, `.disabled`. A radio group whose arrow keys move the choice.
- BloomUI's `SettingsSkeleton(count:)` (`import SettingsDialog`): a settings page's placeholder while its values are read, rows shaped like a titled row with a description and a toggle, instead of a spinner.
- Every one of Bloom's silhouettes is drawn on every platform, from one table (`runtime/web/src/shapes.ts`, the kit's paths and its squircle, copied to Android and SwiftUI by the shape bake): `Avatar(…).shape(…)` and `AvatarGroup(…).shape(…)` cut the picture, the initials and the fill to any `ShapeName` (`.heart`, `.verySunny`, `"4-sided-cookie"`…; a group's ring follows the outline, inside it), and `Shape(name)` draws one as a picture, `.fill`, `.stroke(color, width)` inside its outline and `.image(source, alt)` cut to it (BloomUI's `BloomShape` on SwiftUI). Android drew only the circle and the squircle, and the DOM approximated them with a rounded corner.
- A sheet hosts a screen as any host does: a view that declares its top or bottom toolbar is drawn in a `BottomSheet` the same way it is drawn in a page, a tab or a Deck panel. On the DOM the sheet's body is what scrolls the screen (the frame's gap 0, no padding of the sheet's, the screen at least the body's height, its bars sticky in the flow); on Kotlin the screen in the sheet owes nothing to the status bar, the navigation bar or the keyboard, and the sheet pads only the handle's row. No flag in the screen: the host decides.
- The sheet's close is the host's: every top toolbar drawn in a sheet ends with it (`sheetDismiss` on the DOM, `LocalSheetDismiss` on Kotlin), after the screen's own actions, as a pushed screen's toolbar starts with its Back; what the sheet draws later (a branch, a screen's own regions) is built under it too, and a sheet opened from a pushed screen draws no Back of that screen's stack. A screen no longer draws a sheet-only chrome of its own.
- A welcome deck (`SuggestionStack`) in a sheet scrolls with the screen it is in, as on the page: the sheet's body is its scroller, its timeline and its snap, and the room it opens in is the body's; its wheel glide drives that scroller, not the locked page.
- A screen's bottom toolbar in a sheet keeps its own 12 of clearance and not the device's bottom inset a second time: the sheet already keeps it under its panel.
- `AppShell` folds the sidebar to its `rail` from `lg` when the window cannot hold the expanded sidebar beside the panels, as the old kit's `capacityCollapsed`: narrower than `expandedNavWidth + mainWidth + contextWidth + 2 × compactGutter` (Mention's 260 + 620 + 350 + 16 = 1246) the column is the rail's (`railWidth`, 64), its collapse control held (announced disabled, no press), and the group stays centred on the rail's width. In a centered shell the main and context panels give up what is missing by their widths (608.5 and 343.5 at 1024), as the kit's panels do. The threshold is each shell's own sum of widths, so every app gets the rule with its own numbers; a shell without a `rail` never folds. Web (one media query per threshold) and Android (the window's width).
- A pinned panel card (`Card(…).pinned()`, `AppShell(presentation: .framed)`) beside a column that is not a card keeps no inline room of its own: the row's gap parts them (Mention's 0), and the gutter is the card's only toward the window's edge. Mention's main card is 620 at 361 in a 1440 window, touching the sidebar and the right rail, as the original (it was 604 at 369). The sidebar's column never shrinks.
- `AppShell`'s side columns are never scrollers of their own (`app-shell-sticky-column`, `app-shell-column`): the sidebar's column is the window's height and sticky, as the kit's `stickyRail`, and its destinations scroll in the sidebar's own room (`SidebarScrollArea`); a bounded cell is as tall as its row and what it holds scrolls itself. The wheel over a column reaches the page or that scroller.
- `Viewport.fits(width)`: whether the window is at least `width` points wide, observed like `wide` (a `min-width` media query on the web, the screen's width in dp on Android).
- `Appearance` in the standard library: the person's choice of light, dark or the system's (`AppearanceMode`), kept across launches in a `KeyValueStore` (`mode`, any other value ignored,
  `reset()` forgetting it), observed, and its `scheme` is what `.colorScope(appearance.scheme)` takes (`nil` is the system's). One source for the DOM, Android and iOS, read once as
  the app starts. Read it through a property, `private let appearance = Appearance.shared`, as `Viewport.shared` is.
- `PhotoPicker.pick(source: .camera)` (`.videoCamera`, `Media.bloom`'s `MediaSource`): a photo (a video) the system's camera takes now, given as a pick. Android starts the camera app with `TakePicture` (`CaptureVideo`) into a file of the app's cache, shared through a `FileProvider` the build declares only for an app that picks media (`<applicationId>.bloom-files`, `res/xml/bloom_files.xml`), and asks for CAMERA first when the app declares it; the web asks its file input for the camera (`capture="environment"`), which a phone's browser opens its camera for and a desktop's answers with the file dialog. None when the person backs out.
- `colorPresetLabel(_:)` (`ColorPresets.bloom`): a preset's name as people read it, for a colour picker's rows: the registry's `displayName` ("Amethyst + Ochre + Emerald" for `amethyst-current`, "Slate" for `gray`), or the app's own word where its catalogs have `colorPreset.<name>`. An app no longer keeps its own copy of the registry's names.
- `NetworkStatus` (`AppLifecycle.bloom`): the device's network now, `kind` (`.wifi`, `.cellular`, `.ethernet`, `.offline`, `.unknown`), `isMetered` and `onChange(_:)`. The web reads the Network Information API where the browser has it (`navigator.connection`, its Save-Data) and is `.unknown` elsewhere; Android its default network (`ConnectivityManager`'s transport and `NET_CAPABILITY_NOT_METERED`). BloomUI's `BloomPreferences.autoplaysMedia` reads it, so "on Wi-Fi only" holds a video back on a cellular or metered network, as the kit's `useMediaAutoplay` does.
- `Date.formatted(.relativeTime(presentation:unitsStyle:))` (Swift's `.relative(presentation:unitsStyle:)`): a relative date by the kit's steps (`formatRelativeTime`: minutes, hours, days up to 26, months, years; no weeks), so eight days ago is "8 days ago", never "last week". `.numeric` always writes the number (Intl's `numeric: "always"`, ICU's `formatNumeric` on Android), `.named` a word where the language has one ("yesterday"); `.wide`, `.abbreviated` and `.narrow` are Intl's `long`, `short` and `narrow`.
- `saveFile(data:name:type:)` (`Documents.bloom`, SwiftUI's `fileExporter`): text saved as a file the person keeps. The web downloads it (an `<a download>` over a `blob:` URL), Android asks where to put it (the Storage Access Framework's `ACTION_CREATE_DOCUMENT`, the name filled in, through `BloomResults`) and writes it there; false when the person backs out, a throw where there is nowhere to save.
- `share(url:title:text:) async -> ShareOutcome` (`Browser.bloom`, SwiftUI's `ShareLink`): a link handed to the system's share sheet, the web's `navigator.share` and Android's `ACTION_SEND` in the chooser (the text before the link, the title as the subject); where there is no sheet, or it fails, the text and the link are copied and the answer is `.copied` for the caller to say so; `.dismissed` when the person closes the web's sheet, `.failed` when neither could take it.
- BloomUI's `StepFlow`: the pieces of a short flow of steps (a first run, an onboarding, a setup). `StepProgress(count:current:label:)` draws one segment per step, the steps done and the current one full, read as one progress bar; `stepArrival(forward:)` with `STEP_ARRIVAL_FADE` is the shared x axis on Bloom's `enter` motion (a step slides in from the side the person is going as it fades in; nothing under reduced motion). Mention's welcome is its first user.
- `Pager($page) { … }`: pages side by side, each the pager's size, one in front, swiped one at a time (one fling, one page), the
  binding the page in front both ways. `.pageTransition(.cube)` turns the pages as the outside of a cube while they move, `.fade`
  fades them across, `.slide` (the default) slides; under reduced motion a cube fades. The DOM pages with the browser's own snapping
  scroller and turns each page with a scroll-driven animation (snapping to a rail of its own marks, since a turned box is not where
  it rests); Compose and SwiftUI place each page in its own layer from the pager's position. Nothing runs per frame.
- `.onPressingChanged { pressing in … }` on any view: `true` as a finger goes down, `false` as it comes up (SwiftUI's
  `onLongPressGesture(…, onPressingChanged:)`), beside the view's own `.onPress` and `.onLongPress`.
- `.layerAlignment(x:y:)` on any view in a `ZStack`: the layer fills the stack and its view sits at that fraction of it (a bias
  alignment, 0 the leading or top edge, 1 the trailing or bottom one), so a sticker placed by the data's own fractions never leaves
  the frame. It is flow (a grid whose free room the fractions split on the DOM, Compose's `BiasAlignment`, a `Layout` on SwiftUI):
  no offset, no measuring; the layer's empty room takes no press.
- `ProgressBar(…).timer(ms)` (and `Meter`): the bar fills from empty to full over that many milliseconds at an even pace, a
  compositor scale of the fill; `.paused(true)` holds it in place and `.onComplete { }` runs once it is full. A length of 0 waits
  empty (a video whose length is not known yet).
- `BottomSheet(…).sizing(.fullScreen)`: the sheet is the window, edge to edge (SwiftUI's full-screen cover): no gap, corner or
  grip, its content padding the safe area itself; it still unfolds from its glass source and closes with a downward drag.
- `LinearGradient(colors:)` and its stops take an app's own colours (`Color(hex:)`, a mix, a pair, or a `Color` a view holds) beside
  the colour roles.
- On the DOM a view as tall as its room with an aspect ratio (`.frame(height: .full).aspectRatio(9 / 16)`) takes its width from
  the ratio, as on Compose and SwiftUI: a picture across it no longer widens it to its row.
- `String.localizedStandardContains(_:)` (Foundation's): whether a string holds another, ignoring case and accents, how a search box matches what was typed («reunion» finds «Reunión»); nothing typed is in no string. The web folds with `normalize('NFD')` and the page's lower case, Android with `java.text.Normalizer` and the device's.
- The DOM and Android draw `SubscriptionPlans($plan, { … })`, the kit's plan-selection body (a web or Android build that used it was refused): the hero (the product's name with the chosen plan's label in the primary colour, its subtitle and its price, worded or an `amount` of a `currency` with its `suffix` and `priceDescription`), the app's `controls`, the plans in Bloom's `Segmented` (md, centred, scrolling sideways when wide), the chosen plan's benefits (an icon column, a title in the display face, a line) and the plain `moreBenefits` button, or `fallback` with no plan chosen; then the `terms`, the solid `primaryAction` across the column (disabled while no enabled plan is chosen, the action says so, or it is loading) and `footer`. `heroBackground` is artwork behind the hero (`heroBackgroundHeight`, 260), faded into the surface, the hero 96 down over it. One column 640 at most, 20 at the sides, 24 above and below and 28 between its parts, in pure flow (the artwork and the body share one grid cell). The plans are a list of the app's structs (`id`, `label`, `subtitle`, `price` or `amount`/`currency`/`locale`/`suffix`/`priceDescription`, `benefits` with `id`, `title`, `description`, `icon`, and `disabled`); the options are read where they change, the app's own views kept while the plans they change are drawn again.
- `TabContent(of: route) { tab in … }` and kept tab screens: the stack moving between two routes with one `@tab` address (`/@ada` and `/@ada/media`) keeps the screen drawn, and only its `TabContent` draws the tab in front again. Each tab is still an entry and an address (Back returns to the tab before, a link opens its tab). On the web no toolbar transformation runs for it and the tab slides in from the side the strip moved to (`Tabs` notes its moves), 24px and faded in over 240ms on the compositor, while a view the screen handed to both tabs (a summary, a strip) stays still; on Android the entry's route (or the foot's tab) changes in place, Back and its gesture return to the tab before first, and the tab fades in over the one before (`AnimatedContent`). On Android `@Environment(\.pathname)` is the stack's route in front.
- `TextField(…)` and `TextEditor(…)` take `.caret($at)`, the caret's offset in UTF-16 units (a selection's end) both ways: written as the person types or moves it, and a value set from code moves it there, after the text the same change wrote (an autocomplete puts `@handle ` in and the caret after it). `.onKeyCommand { key in … }` is asked about ArrowUp, ArrowDown, Enter, Tab and Escape (no modifier key held) before their default, and `true` keeps the key from the field: an autocomplete moves and chooses with them while its list is open. On the DOM and on Android (hardware keys there).
- `TextField(…).floatingLabel()`, `SecureField(…).floatingLabel()` and `TextEditor(…).floatingLabel()` (the old kit's `FloatingLabelInput`): the label sits in the field where the text starts, 14 in the placeholder's colour, and floats to the top as the hint's 12 caption while the field has focus or text; the field is taller to hold it (25 above the 14 on 16.8 text, 7 under it: 48.8 for a line on the web), no placeholder is drawn and the label names the input. Web, Android, iOS.
- `TextField(…).shape(.pill)` and `SecureField(…).shape(.pill)`: the shell's corners are half its height (the kit's `radius={999}`, oxy's sign-in fields); `.rounded` is the field's own 12. With `.frame(height:)` the shell is that tall. Web, Android, iOS.
- A top toolbar's item that appears or leaves with its context (an `if` in `.toolbar { … }` or `.toolbarLeading { … }`) plays the change, as the old kit's ScaleAndFadeIn and ScaleAndFadeOut did: it grows in from 0.7 and fades in, or shrinks to 0.7 and fades out in its place and out of reach, over 300 ms on `cubic-bezier(0.455, 0.03, 0.515, 0.955)`; a screen's first build plays nothing. On the web any branch in the toolbar's rows (or a button group of them) plays it (`presence` in the runtime's core); on Android an `if` with a plain condition and no `else` written directly in the slot is drawn in `ToolbarItemPresence`, its leaving item a picture of its last frame.
- A top toolbar over media: `TopToolbar(…).tone(.onImage)` (the original kit's `PageHeader tone="onImage"`), drawn by the DOM and Kotlin. While a video of its screen is under the toolbar's row it is only its glyphs, white over the picture (no glass on its controls, no edge effect, no docked fill) and a `.titleReveal(.onScroll)` title is not there; once the video has scrolled out from under it the toolbar takes its glass, its edge and its title back, over 200 ms. The DOM learns it from an IntersectionObserver whose root is the line of the toolbar's foot (nothing runs as the page scrolls; the change is opacity and colour); Kotlin from each `Video`'s place in the window (`ScreenScroll.media`). A reel, all videos, keeps the toolbar light. The contract is `docs/toolbar-contract.md` §6.
- `.titleReveal(.onScroll)` does something on the DOM: on a toolbar not over media the title arrives over the scroll's first 20 px (a scroll-driven animation), as Kotlin's does. It did nothing there, so a video's page showed its title over the player.
- `TopToolbar(…).frame(maxWidth: W)`: the bar is as wide as the column under it and sits in the middle of the screen, so its title is centred on the column, not on the window. A screen names its column once (`let mainWidth`) and the content, the toolbar and the bottom toolbar (the composer) use it, so the three line up. DOM and Android; the iOS navigation bar owns its width, so SwiftUI keeps the value and does not apply it.
- `TopToolbar(…).titleAction("label") { … }`: the whole title (its visual, capsule and text) is one button of at least 44 points, pressed like the toolbar's buttons and announced as a button named by the label (Android and the DOM).
- `.tracking(0.5)` (`.tracking(-1)`, `.tracking(spread)`): a letter spacing in points, as SwiftUI's `.tracking(_:)` takes it, beside the em tokens (`.wide`). The checker takes a number written out or computed (a `points` parameter of the spec); the DOM writes it in px, Android in sp (`Text(trackingPoints:)`). A number written out used to be refused (B0502).
- BloomUI's `EmojiPicker` module: `EmojiPanel(onSelect:)`, an emoji picker in pure flow (Mention's `EmojiPickerSheet` and its curated set): a row of category tabs that scroll their category to the top, each category under its heading eight across, and the recently used first (32 at most, in the app's own store), on the DOM and Android alike.
- BloomUI's `ListSkeleton(count:)` (`import SettingsDialog`, the kit's `ListSkeleton`): a list's placeholder rows, each a 40 disc beside a title line and a shorter one, 16 in with a hairline under it, so an app draws one shared skeleton for a list of people or apps instead of its own copy.
- `RadioIndicator(selected)` (`@oxy.so/bloom-language/settings`, the kit's `radio-indicator`), drawn on the DOM and on Android: the round mark of one choice among several, 16 across (`.size`: 14 for `sm`, 20 for `lg`), the surface on the material in a border hairline with the button shadow, or the accent's gradient (500 to 600) with its inset edge, its white top highlight and a dot in the preset's readable ink; select and deselect cross-fade the two in 200 ms and the dot grows and fades with them. A picture inside the control that chooses it. It replaces BloomUI's pure-Bloom `RadioIndicator(selected:)` of the same release, which drew a flat disc.
- `Video(…).captions([VideoCaption(url:lang:label:)])` gives a video its caption tracks (WebVTT). On the DOM each element drawn gets
  a `<track kind="subtitles">` per caption (a file of another origin is fetched once and handed over as a blob, so the video itself
  needs no CORS), which the controls' existing captions button (C) and Captions menu offer; none shows until the reader turns one on.
  On Android they are media3 side-loaded subtitles: a captions button in the toolbar (wide players), a Captions submenu in the
  settings, and the cue drawn over the foot of the picture. iOS keeps them (`Video.captions`), drawing only what a playlist carries.
- `Video(…).endScreen([VideoUpNext(title:poster:)])` and `.onEndScreen { index in … }`: at the end of a video with Bloom's controls,
  when no next video counts down (the autoplay switch off, its Cancel pressed, or the sleep timer set to the end), the app's
  suggestions over the picture's scrim, YouTube's end screen: two on a phone's player (under 600 wide) and four on a wider one, each
  its poster and title, a press that runs `.onEndScreen` with its place in the list, and the replay under them. On the DOM and Android;
  iOS keeps them.
- A `Video` plays an HLS playlist (`.m3u8`, Oxy's `?variant=hls_master`, or one proxied with `?url=`) on every browser: where the
  browser plays HLS itself (Safari, Chrome on Android) the element is given it; elsewhere (Chrome on a desktop, Firefox) it plays
  through Media Source Extensions with hls.js 1.7.4, vendored byte for byte (`runtime/web/src/vendor/hls.light.min.js`, its Apache 2.0
  licence beside it) and fetched as a chunk of its own only then, adaptive by bandwidth and capped to the player's size, ten seconds
  ahead as on Android. A media error is recovered once.
- `Video(url: hls).fallback(original)` (also on `Video(player:)`): the original file behind the playlist, played from where the
  playlist was, still playing, if it fails (its manifest, its segments, a browser with neither HLS nor Media Source Extensions), on the
  DOM, Android (media3) and iOS (AVPlayer). Without one a failed source shows the unavailable message.
- A position set before the media's length is known (a seek, a resume) is kept and applied once it is. A `play()` the browser refuses
  for a reason other than its autoplay policy no longer mutes the player.
- The player's settings (`Video(…).controls(.automatic)`) have Loop, a checked row that turns the player's own loop on and off (the
  video starts again at its end, so nothing plays next), and a Sleep timer submenu after YouTube's: Off, 10, 15, 20, 30, 45 or 60
  minutes (written in the reader's language, `15 minutes`), or the end of the video. When its minutes run out the video pauses; at the
  end of the video it ends there and the app's next video (`.upNext`) is not offered. On the DOM and Android; `.labels` takes `loop`,
  `sleepTimer`, `sleepTimerOff` and `endOfVideo` (also on iOS).
- `Video(…).nowPlaying(VideoNowPlaying(title:artist:artwork:))` says what plays to the system's media controls while the video
  plays: `navigator.mediaSession` on the DOM (its metadata, the playback state and position, and play, pause, seek back and forward,
  seek to, and next when `.upNext` and `.onAutoplayNext` offer one), a media3 `MediaSession` over the decoder on Android (headset and
  Bluetooth buttons, the Assistant; the generated app links `media3-session`), and `MPNowPlayingInfoCenter` with the remote commands
  on iOS. One video holds them at a time, the last that started, and lets them go when its view goes. Nothing plays in the
  background.
- `Video(…).onCaption { text in … }`: the app draws a video's captions itself (a reel's words over the picture). The track of the
  reader's language (else the first) is followed without being drawn, and the words of the cue showing are handed over as they change,
  `""` between cues: a hidden text track on the DOM (`cuechange`), media3's cues on Android. iOS draws no side-loaded WebVTT yet.
- The captions the reader turns on stay on, in their language, for the next video drawn in the same view (autoplay, a suggestion), as
  YouTube's do, on the DOM and Android.
- On the DOM a paging list (`.scrollTargetBehavior(.paging)`, Clips' reels) keeps the videos of the front page and the page on each
  side ready, as Android's pager does: while a paging list shows videos the pool decodes up to three (`VIDEO_PAGER_DECODERS`), a
  video near the front takes a free decoder (never another's) and loads its source paused (`preload="auto"`, hls.js ten seconds
  ahead), and a swipe to it starts the element already loaded; a page two away gives its decoder up, keeping its position. A
  player that starts takes its decoder first from one neither playing nor warm. The list tells any view marked `data-bl-warm` (its
  `$warm`) when its page comes near the front or leaves it; one observer finds the front for that and `.scrollPosition(id:)`.
- Bloom has one video player on every platform: `Video(…).controls(.automatic)` draws Bloom's controls over the picture on the DOM, Android
  and iOS, ported from the media kit and the original watch player. A scrim over the picture's foot (12% black, and black at 82% fading up
  to nothing at 48% of its height); the speed menu at the top trailing corner (a capsule of the rate, 0.5× to 3×, the accent when it is not
  1×); back ten seconds, the round play button (the text colour's 56 disc, its 28 glyph turning between play and pause, the two shapes of
  the same weight) and forward ten seconds in the middle; at the foot the scrubber (a 4 rail, its buffered part, the fill, the accent and a
  12 thumb while dragged or focused; a slider named "Playback position", its value "1:23 / 3:45") over the time, the length, mute (a
  volume rail beside it under a mouse), picture in picture where the platform offers it and full screen (a wide video turns the phone on
  its side). The controls show while it is paused and hide 3 s after it plays; a tap shows or hides them, a double tap on the picture's
  left or right third skips ten seconds, and on the web Space or K plays and pauses, ← and → skip, F is full screen and M mutes. While it
  waits for data the play button turns to Bloom's spinner (alone over the picture while the controls are hidden); a video that fails
  says "Video unavailable" (with a retry under the controls). `.labels({ … })` words it, `.onTimeUpdate { seconds in }` follows the
  position and `.onEnded { }` runs at the end. A video with no height of its own takes the media's shape once its size is known; under
  the controls it is on black. `.nativeControls(true)` is the browser's own on the web.
- A browser that refuses to start a video (a sound it was not asked for) leaves its `VideoPlayer` paused, not playing; the browser draws
  no cast button over a video; a floating layer (a menu) opened while an element is full screen is drawn in it.
- The player's settings menu has a Quality submenu where the media has renditions: Auto, then a row per picture height of the HLS
  playlist, the highest first ("1080p HD", "720p HD", "480p"; `qualityRows`), its title saying what plays ("Quality · Auto · 720p",
  "Quality · 1080p HD"). On the DOM the renditions are hls.js's levels (a row sets the next level, Auto lets hls.js choose by bandwidth
  and size); on Android media3's video tracks (a track selection override, cleared for Auto). The "4K" / "HD" badge on the settings
  button follows the rendition playing. `.labels` takes `quality` and `qualityAuto` (also on Android and iOS).
- `Video(…).startAt(seconds)` starts a video at a time (a link to 1:23, a timestamp in a description), applied before it loads; a
  new value moves it there, playing or not. Web, Android, iOS. A `VideoPlayer`'s `seek(to:)` before the player has a decoder or a
  length is kept and is where it starts (on the DOM it waits for the length instead of being lost to the load).
- `.animation(Animation, value)` on the DOM: an app's own length, cubic-bezier and wait as the scope's transition
  (`--bl-motion-wait` beside `.delay()`); a change of the value that resizes the view plays its size from the size it
  showed (the runtime measures it, `ResizeObserver`); a timing of no length commits the change at once, so the next
  plays from it.
- `m$blur(node, radius)`: `.blur(radius)` on the DOM, the view's own pixels blurred (`filter: blur(<radius>px)`), followed when the radius changes; 0 draws it sharp.
- The browser's chrome follows the app on the web, with nothing in the app: `theme-color` is the page's background in each scheme (the app's preset or seed, a person's own preset, a screen's claim of a colour), rewritten live as it changes; black while a `.tone(.onImage)` toolbar is over a video at the window's top (a reel, a video's page); a screen's own with `.documentMeta("theme-color", c)`; dimmed through the backdrop while a dialog or a sheet is open. `color-scheme` says the scheme an app chooses. The build's head has `<meta name="color-scheme" content="light dark">` beside its two `theme-color` tags, and the prepaint writes the saved colour into them before any script, so the address bar never flashes the build's colour.
- `Gallery` draws on the DOM, presented by `.fullScreenCover($open, Gallery(items))`: the kit's `ZoomableMediaGallery`. Its pictures (`GalleryMedia`, now in the standard library: `uri`, `previewUri`, `alt`, `aspectRatio`, `shareUrl`) page sideways at 0.9 of the window and their `.mediaCorner`; a tap or a drag past 0.15 of the window's height closes it, two fingers zoom it to 3 and one pans it while zoomed; the "2 / 5" pill with the dots (or `.pageIndicator(.thumbnails)`'s strip), the alt text over them, the arrows, Escape and the arrow keys, and Share where the browser shares. `.page($index)` is where it opens and follows each turn, and `.style(.page)` paints it on the theme's background. A press closes it and then clears the binding. Android does not draw it yet.
- `.keyframes(KeyframeTrack…, trigger)` on the DOM: one Web Animations track, each keyframe on its own duration and curve
  (opacity, offset, scale, rotation, a mask's place). `.onToolbarRoom { width in … }`: the room a top toolbar action can
  grow to, measured by the runtime. `.aliaVoice(level, speaking, speaker)`: Alia's aqua light (Gemies' `AliaAquaSurface`).
- `m$mask`: a `LinearGradient` as the view's `mask-image`, its frame and offset as `mask-size` and `mask-position`, which
  `.bl-animated` transitions. `LinearGradient(stops:)` draws each `Gradient.Stop` at its own location (it drew the
  colours evenly spaced).
- `navigationAddress(href, replacing)`: going to an address on the DOM (`routeOfPath`, then the stack's push or replace; anything else through `openURLAction`), what `push(href:)` and `replace(href:)` build to.
- `.onLayout { event in … }` on the DOM: the view's frame (`event.nativeEvent.layout`) after each layout that changes it,
  measured by the runtime (`ResizeObserver`), to time what a view plays from its own size (a phrase travelling its
  overflow). `.animation(cond ? Animation.easeIn(…) : Animation.linear(…), value)` is typed as a timing each way, and a
  mask's size changes at once (only its position plays).
- The DOM runtime's scrollbar: every scroller gets a thin bar in the theme's `textTertiary` (`scrollbar-width: thin` and `scrollbar-color` under `:where(*)`, light and dark through `light-dark()`), with `::-webkit-scrollbar` only for a Safari that lacks `scrollbar-color`, and none on a touch screen. CSS alone: no script measures or draws a bar. `.scrollbar(.never | .hover | .always)` is the `data-scrollbar` attribute on `ScrollArea` and now on `VirtualList` too ([docs/web-scrollbar.md](../docs/web-scrollbar.md)).
- The head a server wrote for the page's first address (tags marked `data-bloom-head="server"`, ADR 0013) is the page's while it is at that address: a view's `.documentTitle`, `.documentMeta`, `.documentLink` or `.documentStructuredData` of the same thing waits, and shows once the page is at another address, where the server's tags are removed.
- A bottom sheet's `.maxHeightRatio(r)` and `.maxWidth(w)` on the DOM (`--bl-sheet-max-height`, `--bl-sheet-max-width`), and its `.manualActivation()` accepted.

### Changed

- An engagement `Action` pops its glyph and rolls its count only where it asks, as Bloom's `EngagementAction` did: `.popOnActivate()` pops the glyph (now with its ring bursting outward, on the DOM too) when a press turns the action on, and `.rollCount()` rolls the count from the value the press found to the one it brought (a rising count from below, a falling one from above, 400 ms on `outExpo`). Every action used to pop on any press that turned it on, and Android and iOS rolled every change of a count, a refetch's included; now neither plays for a change no press made. Web, Android and iOS.
- Android's glass is again the one it was before 2026-12-10's rewrite (the owner's call, ADR 0014): `Modifier.bloomGlass` and the Lens
  with its own shader, recipe and numbers, the emitter's glass calls mapping to it as before. Kyant's verbatim AGSL, `Modifier.glass`,
  `GlassScroll` and the dispersion, rim and outer shadow that came with them go. The web's glass is unchanged.
- BloomUI `AppShell`: the compact window's reveal drawer keeps the page as the document (the chat
  shell's document mode, as Gemies' is): the browser scrolls it, its address bar folds away, and
  the compact bar is sticky at the window's foot. `SettingsDialog` is a full-screen sheet in a
  compact window (the kit's compact `SettingsModal`).
- The agent avatar renderer is the runtime's own: the character resolution, the composer and `renderVectorFrame` are
  ported from the React kit to `src/dom/agent-avatar-engine/`, its vector assets are in `assets/avatar-vectors/`, and the
  presets' frames are baked by `scripts/avatars/bake.ts` (it was the root `scripts/generate-agent-avatars.mjs`, over the
  kit). The baked frames are unchanged byte for byte.
- Bloom's faces are every app's, on the web and Android, with no copy in the app: Inter for the text, BlomusModernus for the
  titles. The Android project packs `InterVariable.ttf`, `BlomusModernus-Regular.ttf` and `-Bold.ttf` (with Inter's licence) in
  `assets/fonts/`, where an app's own file of the same name (or its `Inter.ttf`) replaces Bloom's; before, an app that packed none
  (Mention) drew in Roboto. The web stylesheet declares the faces once, as the root tokens `--bloom-font-sans`,
  `--bloom-font-display` and `--bloom-font-mono`, which every rule reads (the bottom bar's labels were the system's face).
- A text that is a heading (`.headingLevel(n)`, `.role(.header)`) is set in the display face, whatever step it is set in, as the
  kit's `Text` set a heading: a settings section's title, a screen's own heading. The title steps of the ramp (`large-title`,
  `display-1`…`4`, `title-1`…`3`) already were; every other text is Inter. A face the text names (`.font(.mono)`) wins.
- Each face has a fallback sized to its metrics (`"Inter Fallback"`: Arial or Roboto at 107.04%; `"BlomusModernus Fallback"`:
  Georgia or Noto Serif, each cut), so a text drawn before its face arrives keeps its width and lines when the face swaps in.
- `.font(.mono)` sets the text's face on the DOM (it set nothing, and dropped the text's step); `.font(.display)` is B0510: a view
  never names the display face, Bloom's `Text` sets it.
- A bottom bar's tab is Bloom's Button on the web (plain, a pill, its glyph over its name; ADR 0015): the bar sets its room (the glass
  capsule's 54, folded 35; the bare bar's 76.5 × 50 plate) and the colour of the tab in front, on the capsule's `.wash` pill or the bare bar's
  plate; the Button draws its states. The tab's own colours, border, cursor and selected fill are gone.
- A dialog's close is Bloom's Button (a glass circle with the close glyph), a toast's action and close are Buttons (plain, compact; the close
  icon-only and round), the error boundary's retry is a solid Button, and a text field's actions (the clear ✕, the reveal eye, a collapsed
  search's toggle, a floating search's glass cancel) are icon-only round Buttons (ADR 0015). Their own CSS, sizes, hover and press states
  and the `--bl-tf-action-*` and `--bl-dialog-action-fill` paints are gone.
- A code block's copy, a composer tile's remove, a collapsed breadcrumb's `…` and the date picker's month arrows are Bloom's Button (icon-only,
  compact; the remove a glass circle over the tile), their own CSS gone (ADR 0015). A test fails when a raw `<button>` is made anywhere but
  `buttonNode`, unless it is a control of another concept named in its list (a switch, a select's field, a calendar's day…), a list that only
  shrinks.
- A post's action (`Action(.like, "Like").count(3).active(true)`) is Bloom's Button on the web and Android (ADR 0015): plain and compact, its
  ink the neutral tint at rest and its tone's when it is on (`.selected`), over a picture the media's ink; the bar only lays the actions out
  (bled by the compact Button's padding, 10) and sizes their glyph and their tabular count, and the pop and the count's roll stay. The
  action's own `<button>`, padding, pill, colours, press wash and focus ring are gone. A suggestion card's action is an outline Button in the
  accent. Both leave one-button.test.ts's list.
- A bottom bar's selected paint is the bar's one pill under its tabs, slid to the tab in front (the capsule's `.wash`, the bare bar's plate):
  on the web a `.bl-bottom-pill` (`--bl-tab-at`), on Android the capsule's pill that already followed a drag; a tab is Bloom's Button on
  Android too (plain, its glyph over its name) and paints no selected fill of its own, its own press and layout gone.
- On Android the toast's action, a search field's clear button, a secure field's reveal button and the toolbar's round icon button (a sheet's
  close, a search's cancel) are Bloom's Button (ADR 0015); a post's action no longer takes a selected wash.
- No control casts a shadow (the owner's call, ADR 0015): a Button (every style and tone, `.inverted`, `.colors`, a toolbar's over media), a
  switch's thumb, a checkbox, a radio, a select's trigger, a slider's rail, fill, thumb, dot and bubble, a filled tab, a date picker's chip and
  time field, the video scrubber's thumb, on the web, Android (the slider, the settings select, the refresh disc) and iOS (the switch, the
  settings select). The paint engine's `BUTTON_SHADOW` and `--bl-btn-sh` are gone.
- A top toolbar over media (`.tone(.onImage)`) keeps its controls' glass and the theme's ink (there is no clear material): only its edge
  goes, and a title that waits for the scroll, on the web and Android.
- `Chip` is Bloom's Button (ADR 0015) on the web and Android: a compact pill, `.subtle` unless it says, the solid pill of its tint once
  chosen (`.selected`, `.toggle`), `inverted` an outlined Button; `.onClose` is a second Button, a compact circle. The chip's own size
  table (20 to 44), tone palette and remove disc are gone; `CappedChipRow`'s "+N" is a compact subtle Button.
- A `Chip`'s sizes are the kit's `CHIP_GEOMETRY` on the DOM and on Android: `md`, the default, is 24 tall with 6 at its sides (it was 32 with 12); `xs` 20, `sm` 24 at 12/16, `lg` 28, `xl` 32 with 12 and an 8 gap, `2xl` 44, at least 48 wide. A glyph in the chip takes the rung's box (13, 14, 16, 18) and the remove button sits in it with a 16 cross. Only an outlined or an inverted chip draws a stroke, and `inverted` is the kit's: a hairline on the page at rest, the page's reading pair turned over once on. A row that drew the old 32 asks for `.size(.xl)`.
- A `compact` Button is 28 (the owner's parity call, ADR 0015) on the web, Android and iOS, its glyph 16. Under touch its 44 target reaches
  past its box and takes no room, as Android's `clickable` widens a small target (the web drew a 44 box, which moved a row's trailing ⋯ 8
  in and made a row of compact Buttons 44 tall).
- A post's action row is the original EngagementBar's again: each action as tall as its glyph and 2 more each way (24 at `md`), 6 of room
  each side and 4 between glyph and count, the row bled by 6 (the compact Button's 10 and 28 had grown every post), on the web and Android.
- DOM: the compact window's reveal drawer (`AiChatShell`, and `AppShell(drawer: .reveal)` which is a configuration of it) is drawn the same in every app, Gemies' way: the page slides aside by the sidebar's width as a card, the theme's 12 above and below and 24 round, with the card's shadow, the sidebar uncovered full height and what is left of the page the scrim. The shell no longer takes `revealGap`, `navInset`, `navInsetBlock` or `revealFramed` (and `AppShell` no longer has `revealGap`, `drawerInset` or `drawerInsetBlock`): they made Mention's drawer a different one (a flat page, a sidebar inset 4 and 8, a page 20 further). The room the page keeps above and below while it slides is the theme's `--bl-panel-gap`, so an app's `paneGap` (Mention's gutter 8) is the docked page's from 768 only. A test builds Gemies' and Mention's compact shells and compares every property of every part, with the declared differences listed.
- The DOM runtime the compiler embeds is every module of the language's `src/dom/`, found at build time (`build.rs`), as a bundler finds what it imports: a new runtime module needs no entry in a list. Before, a module missing from the list broke `bloom dev web` and `bloom build web` with "not found".
- `AppShell(deck:)` is a builder (`deck: { Deck(...) }`) and draws `main` (and `footer`) as the Deck's FIRST panel, from `lg` (`Viewport.shared.wide`): the app's page stack is
  mounted once, owns the address bar and the browser's Back and Forward, and every press outside a panel (the sidebar) reaches it; the Deck's columns keep their own histories apart
  (`NavigationPanel(active: false)`). Below `lg` no Deck is made. A shell with a Deck needs no `scroll: .bounded` or `style:`. `DeckPanelState` loses `flexible` and `controls`
  (the fixed main panel is the shell's: `panelGrow(false)`), `DeckState` gains `leading`, `use(key)`, and `@Environment(\.deckHosted)` says a view is in a Deck panel.
- `Viewport.shared.wide`: the window is 1024 CSS pixels (the web's `lg`) or wider, observed like `regular`.
- A Deck row's panels are drawn at their width from the first frame: the grow-from-nothing entrance is for panels added to a row that is ready (`data-deck-ready`).
- An avatar group lays its faces out in the flow: a stack is a grid whose columns are the step between faces (no negative margins), a row a flex row with a gap, a conversation one grid cell in which each face's slot is padded to its place (no absolute positions). `.underlay` is a sticky layer in the page's grid cell, as tall as the window, with no negative margins.
- DOM `BottomBar`: the glass style (the default) is the original `TabBar`, as the Kotlin runtime
  draws it: the tabs in one floating capsule (62 high, 12 from the window's sides), each its glyph
  over its 9.5/13 label, the tab in front on a pill in the accent, and `.action(FAB(…))` beside it
  as a 62 squircle. The capsule folds to its glyphs (44 high) as the page scrolls down and the
  action steps aside; scrolling up brings them back. `.minimize(progress)` drives the fold instead.
  `.style(.bare)` is unchanged.
- DOM top toolbar: a pushed screen's floating toolbar (it carries Back) is 12 above and below its
  floating controls (68 under a finger), as the original floating toolbar and the Kotlin runtime's
  pushed toolbar are; other toolbars keep 56.
- DOM `Dialog`: `.sideGutter(_:)` and `.maxHeightRatio(_:)`. With no gutter the card is the
  window's, with no corners, rim or shadow (a full-screen sheet with `.maxHeightRatio(1)`).
- The components' inner parts round by one concentric rule: a shape publishes `--bl-shape-radius` and `--bl-shape-inset` (its padding and border) and the part takes the difference. A segmented control's tab, a switch's thumb and a menu's item use it instead of a radius set by hand; a menu's item goes from 10px to 9px (16 less 6 of padding and 1 of border).
- The DOM runtime no longer reads the React kit's source: its generator takes the colour and paint engine from the runtime's own
  bundle (`paint-engine.generated.js`) and the few values the kit computed from `scripts/dom/inputs.json`; the Markdown parsers and
  the glyphs are the runtime's own files; the design tokens it bakes are in `src/design-tokens/` and Bloom's faces in
  `assets/fonts/` (which the compiler embeds). The generated files are unchanged byte for byte.
- Web screens are one flow column in every host: toolbar, content and bottom toolbar one after the other, the bars `sticky` at the edges of whatever scrolls the screen (the window in the document, the pane in a bounded host: the compact pane, a Deck's part). The bounded hosts no longer lay the toolbar over a padded scroller: no padding for a bar, no bottom clearance, no content masks, no z-index on the bars, no absolutely placed tab bar. The toolbar no longer covers the scrollbar, the first row starts under the pinned strip and the last row ends right above the banner. Lists and scroll restoration use the scroller that actually scrolls them; a list's end mark makes its observer when it enters the page.
- A top toolbar's row is exactly one row (56), so the room it reserves over the content, `--bl-reading-top`, is the CSS token (the row plus the inset it pads by) and nothing measures the bar with a `ResizeObserver` any more; an app's own view used as the bar (`presentation(.content)`) is the one toolbar that is as tall as it is, and it still publishes its height.
- `UserHoverCard` is laid out in the flow: its head is a grid (the cover edge to edge, the avatar overlapping its foot, the action beside the avatar) and its blocks are 12 apart by the card's gap, with no negative margins and no absolutely placed action. A hover card's panel has no inset around a person's card, which brings its own gutters. Measured on the Pixel: the same positions to the pixel.
- `UserHoverCard` is the reference card: an optional banner across the top (`cover`; `""` is the popover fill) with the 64px avatar over its foot in a ring of the card's surface and the action on the right under it (without a banner, the avatar and the action share the top row), then the name (18, bold) with the badge after it, `@username`, the bio (text clamped to three lines, or the app's own view with its links), the counts in one row ("461 Following   11M Followers", each a button with `onPress`) and the footer. 300px wide, 16 on every side, in the flow; the activity footer and the stat tiles are gone. On its own, or in a bare hover card's panel, it is its own material surface in the colour it wears.
- `HoverCard`s with the same `.id` are one card: the pointer going from one trigger to another (an avatar, a name, a @handle) while it is open, or within its close delay, takes the same card there, sliding 180 ms by its transform, with nothing built or read again.
- A surface opened from inside a view with a colour or a scheme of its own (a menu, a popover, a hover card, a dialog, a sheet) lives inside that view, so the theme cascades to it by inheritance, live; at the end of the body otherwise, or when that view would hold a fixed surface wrong.
- A toolbar's scroll edge is a plain gradient of the surface it sits on (`--bl-edge-fade`: the scope's surface, else the page's
  background, whole at the covered edge and gone at the reading edge), on the web and on Android: no blur, no backdrop, no mask of a
  blur. The lengths (48 at the top inside the toolbar's box, 72 above a bottom toolbar), the smoothstep and the `auto`, `always`,
  `softToolbar` and `none` edges are as they were; `auto` still arrives with the first 20 px of the scroll. Removed:
  `--bl-progressive-edge-radius`, `--bl-progressive-edge-mask`, Android's `ProgressiveScreenEdge` and its blur strip.
- Glass on the web is the references' clear lens, not a frosted pane (ADR 0014, `docs/glass-material.md`): a glass button, a group, the
  bottom bar's capsule, `.glass()`, `.blur()` and a search's plate bend what is behind them at their rim (Kyant's AndroidLiquidGlass lens,
  ported to an SVG displacement map baked once per island size, with a little dispersion), over a backdrop made vivid and blurred 1 px,
  under a light tint (`--glass-clear` of the surface's fill); every glass has Kyant's rim (two device pixels of added light lit at 45°, a
  nine-slice per corner radius). The island draws its own backdrop: the layer inside it read nothing on Chromium, so the old glass never
  frosted there. Safari, Firefox, menus, sheets and dialogs frost (`--glass-filter`) under the same rim. No shadow and no sweep on any
  glass. Tokens: `--glass-lens-filter` and `--glass-clear` are new; `--glass-filter-moving`, `--glass-rim`, `--glass-rim-width`,
  `--glass-rim-light` and `--glass-shadow` are gone.
- The web's glass that bends (a glass button, a group, the bottom bar's capsule, `.glass()`, `.blur()`, a search's plate) is Liquid Glass
  UI's glass, copied from its source (MIT, NOTICE): its WebGL2 renderer and shader unchanged (`glass-engine.ts`, one shared context, each
  island drawn into a canvas inside it), its button's numbers (bevel, a 44-unit bend with 0.12 colour split, blur deepening to the rim, the
  top reflection, inner shading and ring, side-lit rim, mirrored surroundings), clear glass tinted 0.6 white or black by the page
  (`--glass-tint`, `--glass-cover`), `glassProminent` tinted with the button's fill. What lies behind is their page snapshot
  (`glass-snapshot.ts`), taken at rest and read shifted while the page scrolls under fixed glass; a toolbar's glass shares one picture.
  No shadow, no press light, no hover swell, nothing drawn at rest. Without WebGL2 the glass is solid. The SVG lens, `data-bl-lens`,
  `data-bl-scrolling`, `--glass-lens-filter` and `--glass-clear` are gone; panels keep the frost and Kyant's rim.
- A floating panel (a menu, a popover, a hover card, a select's list, a date picker, a dialog, a sheet) is the glass at its `overlay` level:
  the same blur, levels and rim under a more opaque veil of the theme's background (`spec.glass.overlay`: 50 % light, 40 % dark, against a
  bar island's 20 % and 12 %), so what it holds reads over busy content. Web `--glass-overlay-veil` (`glass(e, true, 'overlay')`,
  `data-bl-glass="overlay"`), Android `GlassTokens.OverlayVeil*` (the menu, the dialog, the sheet, the popover and the anchored menu), iOS
  `.glass(.overlay)` (a detached sheet).
- A press on a glass button, a group or the bottom bar shows no light, no glare and no sweep: its feedback is the button's own (a glass button
  scales a little, a flat one takes its pressed fill). `glass()` takes no `interactive` option. On Android a control's press pool, lift and
  rim glare are 0 (the jelly's scale stays); a menu's press keeps its light.
- The Android language host resolves its native menu and glass controls from Bloom's bundled `@oxy.so/bloom/lens` entry point.
- The web top toolbar's blur and gradient now start at the top of the window, behind the status bar and the camera cut-out, wherever the toolbar is at the window's top (a full screen, the compact shell's page), and still end where the row ends. Before, only a toolbar with `.safeArea()` did, and the default was off on the web, so under the cut-out there was a band with no effect. The toolbar's box pads by `--bl-top-inset`: the safe area at the window's top, 0 in a panel that is a gap from the edge (a Deck's panel, a pinned card, the chat shell's docked page), a sheet, a dialog, a popover and a card in the flow, decided from the frame's own gap token, with nothing measured. `.safeArea(false)` opts out and `.safeArea(true)` forces the device's inset (`data-safe-area` is now `on` or `off`). A connection notice above the app now spends the inset, so the toolbar under it no longer adds it a second time.
- The web top toolbar's edge effect (the blur and the content fade under a floating top toolbar) stays inside the toolbar's own box: it starts at the box's top and ends exactly at the row's foot, with no 48px tail below it. The ramp is the box's last `min(48px, box)` on a smoothstep that is flat at both ends, and the content's own fade uses the same curve inside the box (it no longer runs 48px past the row). The bottom edge is unchanged.
- A highlighted menu row, select option or menu row on Android is a translucent layer of the menu's ink over the glass
  (`spec.glass.state`: 10 % at hover, keyboard focus and the chosen row, 14 % pressed; the web's `--state-hover`, `--state-pressed`,
  `--bl-menu-row`, `--bl-menu-row-pressed`; Android's `GlassTokens.StateHover`/`StatePressed`), never an opaque fill, its corners
  concentric inside the menu's padding (the panel's radius less its inset): a select's option no longer has a 10 px corner of its own
  and Android's plate is no grey gradient pill.
- A `Submenu` on the web opens beside its menu under a pointer that hovers: a panel of its own, past the menu's end edge (its start edge
  when the end has no room, `placeBeside`), its first row level with its row, growing out of the row, in the menu's glass. Resting on the
  row opens it (`HOVER_OPEN_MS`), a press and → too; a pointer heading for it across other rows keeps it (the safe triangle, `aiming`,
  `AIM_MS`). On a touch screen, or with no room on either side, its rows replace the menu's under a Back row, as before. Submenus nest;
  ← and Escape close one level and give focus back to its row, a press in the menu closes the submenu alone, a press outside closes every
  level, and a row chosen in any level closes them all. The open submenu's row keeps the highlight.
- On Android, Back, Escape and the left arrow close a menu one level at a time (a submenu back to its menu, then the menu), as the
  predictive back gesture already did.
- Bloom has one spinner on every platform, the one Bloom's kit drew: a solid shape that morphs into the next of its loop of seven (a soft burst, a 9-sided cookie, a pentagon, a pill, a sunny star, a 4-sided cookie, an oval) every 650 ms on the emphasized curve, while the whole of it turns once every 5 s. Its frames come from the same rounded-polygon morph engine on every runtime (the DOM builds them as it draws, `shape-morph/`; Android and SwiftUI read them baked by `runtime/web/scripts/shapes/bake.ts`). `ProgressView()`/`Loading()` draw it at xs 16, sm 20, md 24, lg 44 in their tone (the accent by default, `.tint(…)`, or `.foreground(…)`), centred in 16 of room (`.style(.inline)` and `.style(.top)` as the kit had them); `SpinnerIcon()` is the glyph alone (26 by default); a busy `Button` keeps its content in place, unseen, under it at its size's glyph (14, 18, 20, 20, 24); a loading toast and Android's pull to refresh draw it too. The platform rings (the CSS border spinner, Compose's arc and React Native's indicator, SwiftUI's `ProgressView`) are gone. Web, Android and iOS.
- Glass views and groups on iOS resolve the UIKit material through the same capability as Bloom surfaces.
- Android's surfaces draw no shadow the app did not ask for (ADR 0015, the owner's call): a raised card and the AI chat's message bubble
  are set off by the theme's hairline, a toast by its own border, and the anchored menu and the popover cast none
  (`Modifier.bloomElevation` is gone). `no_shadows.rs` reads the Android and iOS runtimes' sources and fails on any Compose or SwiftUI
  shadow; a text's own `.textShadow(…)` stays.
- A `NavigationStack` on the DOM is a native stack: the screens under the one in front are kept as they were while they are covered (out of the layout, the accessibility tree and the focus order, their videos paused, claiming no colour or page flag), and Back (the toolbar's, the browser's) shows the covered screen exactly as it was left: the same nodes, no `.task` run again, nothing read again, no skeleton, where it was scrolled to before the page is painted, and the focus where it was. A screen that leaves the stack (Back, a replace, a reset) goes with what it drew. Each page of a tab bar is kept once shown, as a tab navigator keeps its tabs. Before, the stack drew only its front screen and built the one under it again on Back.
- `keepAlive(parent, className, made, build, inside?)` (`navigator.ts`) is that retention as one primitive, for the stack's screens and for any view that keeps a child alive while another is shown (a tabs screen's pages): `cover()`, `uncover()`, `dispose()`, `active`; a node another child takes while it is covered (a summary handed to every tab) is given back on `uncover()`.
- Android: `TabContent` keeps each tab composed once drawn instead of drawing it again (its state, its list's scroll, nothing run again), out of the layout and of `.onScreenFocus` while another tab is shown.
- `.onScreenFocus` runs each time a screen (or a kept child) is in front again, and its end when it is covered.
- A scroll restoration still waiting for a screen's content ends when a newer one of that screen starts or the screen is left.
- Android: `Navigation.kt` compiles again (a history snapshot read the foot's route through `buildList`'s receiver).
- A test fails when any rule of the runtime's stylesheet, the theme's tokens included, draws a shadow (a `box-shadow` layer with a blur or an
  offset other than a one-pixel hairline, or `filter: drop-shadow`): rings, focus rings and hairlines pass, and the list of exceptions is empty
  (ADR 0015, the owner's call).
- Nothing casts a shadow (ADR 0015, the owner's call): the glass loses its inner dark band (`--glass-ring`, `spec.glass.ring`, Android's
  ring in the glass shader), an elevation is the surface's hairline (`--surface-elevation-*` are gone: a card, a toast, a suggestion card,
  the chat drawer and the deck's columns draw `--surface-hairline`), and the switch's thumb, the slider's rail, thumb, fill, dot and bubble,
  the checkbox, the radio, the select and the filled tabs draw no shadow; focus rings and hairlines stay.
- `Segmented` is a ButtonGroup of Buttons (ADR 0015) on the web and Android: each option a plain Button, the chosen one `.selected`, standing
  on the island's selected pill (the theme's muted fill, one rule for any chosen Button in a group); `.style(.plain)` draws no island; its
  sizes are the group's (`xs`, `sm` compact, `md` regular, `lg` large). Its track, sliding thumb, size table and own type are gone, and
  with them the thumb's ResizeObserver and frame. `ButtonGroup(…).size(…)` takes `compact`, `regular` and `large`.
- Bloom has one backdrop on the DOM (`backdrop.ts`, `.bl-backdrop`): a dialog, a sheet (a story's too) and the media viewer all draw it, over the whole window from the first frame, and its look (the frost, the wash, the 0.28 dim) and its fade (in over 280 ms on `cubic-bezier(0.33, 1, 0.68, 1)`, out over 150 ms `ease-out`) are declared once. A sheet that unfolds from its control (`.glassTransition(.matchedGeometry)`) and the media viewer's picture that grows out of its thumbnail move on their own; their backdrop fades on its own timing, never with them. The gallery's copy of the backdrop is gone. `backdrop.test.ts` holds every overlay to it.
- `BottomSheet(…).presentationBackground(.transparent)` on the DOM: the sheet draws no panel (no material, edge, shadow or the control's fill while it unfolds), its content on the backdrop alone. The stories viewer (`BloomSocial`) is presented that way and draws no dark backdrop of its own: the story's card unfolds from the ring over Bloom's backdrop, which fades over the whole window.
- `Sparkline(…).foreground(color)` is the line's own colour on every renderer, over the tone `.tint(tone)`
  names: React (`color`), the DOM (`color`, inline, so it wins whatever the order of the chain) and Kotlin (a
  `foreground` parameter). Only the DOM and React drew a sparkline in a colour of its own before; Kotlin emitted an
  argument the runtime did not have.
- BloomSocial's seen ring and a highlight's ring are cut, not stroked or painted: `StoryMutedRing`, the border role filling the ring's box with all but its outer `STORY_RING_SEEN_WIDTH` (1) cut out, the same box as the unseen gradient's 2.5 stroke, so nothing moves when a ring turns grey; a highlight's cover no longer paints the page's colour round its face.
- `TabContent` (`_tabs.bloom`) keeps each tab's page once drawn (`keepAlive`): another tab covers it, and choosing it again (its strip, Back, Forward) shows it as it was left, nothing drawn or read again, no `.task` run again, no skeleton; `.onScreenFocus` in it runs each time it is the tab shown. The views the screen hands every tab (a profile's summary and strip) are one node the tab shown holds, given back to a kept tab where they were, so the strip is never built again and its indicator glides from the tab before.
- A tab change is Material's shared axis X on the DOM (`tab-transition.ts`): the tab leaving fades out moving toward the side of the next one (90 ms, emphasized accelerate), then the next fades in from that side (30 px, 210 ms, emphasized decelerate), one tab in the layout at a time (no overlap, no layout shift), transforms and opacity only, a new choice stopping what runs; a short fade under reduced motion. While the head is in sight the page stays where it is for every tab; under a pinned strip a tab opens at the strip, and a kept tab where it was left.
- Android: the tab coming fades in over the one it replaces (300 ms, emphasized), which stays drawn under it until covered, so a header both draw does not move or dim.
- The underline Tabs' indicator is as wide as the chosen tab's label, under it, as the original app's (Mention on `main`), on the web and
  Android; it still glides to the next tab and takes its width there.
- `Tabs`' underline indicator is Material 3's: 3 high on the strip's baseline with its top corners rounded and its foot flat, half the width of the chosen tab's label (the tab less its padding), centred under it. It glides to the tab chosen next on the emphasised curve (250ms, a millisecond more for every 10px it travels, 400ms at most), its leading edge a little ahead of its trailing one, and takes that tab's width there; a choice made mid-glide retargets it from where it is drawn. On the web it is one box over the row's foot, in the scroller's one cell with the row of tabs (so it scrolls with them and takes no room), moved by a transform only (keyframes of `translateX` and `scaleX`); the strip measures its tab itself (a `ResizeObserver` puts it back under the tab when the tab or the row changes size). On Android the two edges are two `Animatable`s. Under reduced motion (the system's animations off on Android) it moves at once.
- A file's top-level `let`s are read in any order, as Swift reads a file's globals: `let doubled = base * 2` above `let base = 4` checks, and a function's body reads a `let` declared below it. The checker reads the file's `let`s first, each after the ones it reads (`analysis::item_order`; a view exported under another name stays where it is), and the TypeScript and Kotlin emitters declare each `const`/`val` after the ones it reads, where reading it earlier threw (a JS `const`'s dead zone) or gave zero (a Kotlin file's properties in order). A cycle is still an error.
- Bloom's video player (`Video(…).controls(.automatic)`) is built on Bloom's toolbar and its islands of glass on the DOM, Android and
  iOS, after YouTube's player. In the middle of the picture nothing stays but Bloom's spinner while it waits for data: a tap or a key
  pulses the glyph of what it did there (scaling up as it fades, 450 ms), and at the end the round replay button waits; at the foot, 12 in from the sides, the progress bar (a segment per chapter 2
  apart, the played part in the tint, the buffered part lighter, a 12 knob at the playhead; under a mouse a bubble with the time and the
  chapter) over a floating `BottomToolbar`: play / pause and the speaker (its volume rail under a mouse), each a round island, the time
  ("0:07 / 6:14", a group holding a text), the chapter pill (its title and a chevron, listing the chapters) and one group with the
  autoplay switch, captions, settings (the speed; a "4K" / "HD" badge from the picture's height), AirPlay on iOS, picture in picture
  and full screen. Each shows only where the platform and the media have it. A player under 600 wide draws play, the speaker, the time,
  the chapter pill (from 360), settings and full screen, and its settings hold what the toolbar left out. The scrim is only under the
  foot. A tap on the picture plays or pauses it and shows the controls (a double tap on a side third still skips ten seconds; a tap in
  the middle never waits), a mouse's double click is full screen, and each button's hint names its key as the platform writes it (C is
  captions, I picture in picture). While it waits for data Bloom's spinner sits in the middle (after 400 ms, so a quick load never
  flashes it) and in the play island, which takes no press then. A browser that refuses to start it with sound starts it muted, with
  "Unmute" in the speaker's island.
- `.chapters([VideoChapter(title:start:)])` gives a video its chapters; `.autoplayNext($on)` adds the autoplay switch (the app keeps
  the value); `.upNext(VideoUpNext(title:poster:))` and `.onAutoplayNext { }` offer the next video: at the end, with the switch on, its
  card counts down five seconds round a play button and the app goes there; Cancel leaves the replay. `.labels` takes `settings`,
  `captions`, `captionsOff`, `chapters`, `autoplay`, `cast`, `upNext`, `cancel`, `replay` and `playNext`.
- The toolbar's islands gain the pieces the player needed, for every app (`docs/toolbar-contract.md` §7): `ButtonGroup(…).size(.floating)`,
  a glyph segment that is a square (a group of one is a round island), a menu's button as a segment, a text as a pill of words, a switch
  as a segment with a glyph in its knob (`thumbIcon`), a badge on a glyph button (`badge`), and a hidden segment that takes no room and
  no hairline; Kotlin's `GroupText`, `ChromeButton(badge:)` and `Toggle(thumbIcon:)`, SwiftUI's `ToolbarText` and `.bloomBadge`. A
  hidden menu row takes no room.
- The DOM renderer's top toolbar, bottom toolbar and composer are `position: sticky` in the flow of a document-flow screen, so they reserve their own room (the content starts after the toolbar and ends before the bottom toolbar, with no padding by screen) and the content passes under them with their blur. `--bl-chrome-top` and `--bl-chrome-bottom` are the room they take, for a row of the content that pins under the toolbar (`top: var(--bl-chrome-top)`); anchors and `scrollIntoView` land clear of both bars (`scroll-margin`).
- Glass is one material on the web, the bottom bar's: a glass button, a `ButtonGroup`'s island, `.glass()`, `.blur()` and the floating panels
  frost what is behind them through the theme's one material rule (its blur, saturation, contrast, brightness, fill, edge light and rim),
  as the bottom bar's capsule does. A glass surface in the flow was baked into an opaque colour (`--bl-own-backdrop`), a second look that is
  gone; only a flat material (a solid, subtle or outline button, a card) is still baked. A group's buttons draw no layers of their own: one
  backdrop an island.
- The video player's controls are all Bloom's Button (ADR 0015): the replay in the middle and the up-next play (its countdown ring the
  Button's decoration) are glass circles at `xl`, as the toolbar's glyph buttons are glass circles at `regular`; the media viewer's arrows and
  Share are glass Buttons too. Nothing over media draws its own black or white: `--media-canvas`, `--media-ink` and `--media-scrim`
  (`spec.glass.media`), on the web and Android alike.
- The web's glass is one CSS material, Android's recipe with the theme's numbers (`spec.glass`, ADR 0015): a body (`::before`, the backdrop
  blurred 5 dp, saturated, its levels lifted, under a veil of the theme's background) and a rim (`::after`, the glass under it through
  vibrance), drawn by the compositor from the page's pixels on every frame. The WebGL renderer, its picture of the page and its canvases are
  gone (`glass-engine.ts`, `glass-snapshot.ts`): no glass JavaScript at rest or in a scroll, 13–15 MB less canvas on a feed. `glass(e)` takes
  no options. Panels fade by their layers and content, never by their own opacity.
- The modal backdrop, cards' elevations and the toast's edge and shadow come from tokens (`--scrim-color`, `--scrim-filter`,
  `--surface-elevation-*`, `--surface-hairline`); a dialog draws no edge or shadow of its own (glass casts none).
- The DOM renderer's document no longer stretches at the end of its scroll (`html, body { overscroll-behavior: none }`: no macOS rubber band, no phone glow, no pull-to-refresh). A panel's own scroller still bounces natively (`overscroll-behavior: auto`); the sidebar, the menu and listbox lists and the dialog body keep their scroll to themselves (`contain`).
- A `BottomSheet().glassTransition(.matchedGeometry)` unfolds from its control as Bloom's outlined presentation drew it:
  one progress over 280 ms opening and 220 ms closing (`cubic-bezier(0.2, 0, 0, 1)`) moves the panel from the control's
  centre, grows its material from the control's capsule to the panel's corners over the control's fill, scales and fades
  the content in late, and draws above it the control's own face (gone by 5.5 %) and Alia's light, held at the frame it
  showed, along the growing outline; the backdrop follows the progress and the control's light resumes from that frame.
- Panels cast no shadow (glass casts none): a menu's or popover's floating panel, a date picker's and a user card drop their own shadows
  (`--bl-menu-shadow` is gone) and the user card its hairline over the glass's rim. The surfaces that keep one take the spec's elevation
  roles and hairline (`--surface-elevation-s/m/floating`, `--surface-hairline`): a suggestion card, a chat message card, the chat drawer's
  card, a deck's navigation column and a toolbar's title capsule. A guard (`surface-guard.test.ts`) fails on a backdrop filter that is not
  the glass's or the scrim's, and on a literal colour or shadow not on its list of what is left (Phase 2's controls and content colours),
  which only shrinks.
- A tab switch never waits on the DOM. `Tabs`, `Segmented` and the tab bar mark a press in the frame after it and give the app the choice once that mark is painted (`choice.ts`): building the tab, reading its data or writing the address no longer holds the selection back. The control shows the app's value again as soon as the app writes one, or a second after a press the app does not take.
- `TabContent` switches at once: the tab chosen is in place in the flush that chose it (its skeleton the first time, the page it left after) and then fades in from its side; the tab leaving no longer fades out first (90 ms before every switch).
- `TabContent(of: value)` with a value that is no route (`TabContent(of: feed) { key in … }`) keeps each of a screen's own tabs once drawn, as route tabs are kept: drawn again with another value it shows that tab's kept page, nothing built or read again. On the DOM a region drawn again with the same node keeps it in place.

### Performance

- Alia's light rests at rest: it travels one lap when it comes into view and when the person comes to it (a pointer over it, a press, the
  focus), then keeps its place and draws no frame (it kept the compositor turning for as long as it was on the screen). Android the same,
  on its appearance and on a touch or a hover.
- Android: a swipe between tabs composes nothing at each frame. The bar's plate follows the pages in an effect and is read only where it is placed (the capsule, its tabs and their labels recomposed 120 times a second); a page's place beside the one in front and whether it is measured are derived, so a page recomposes or is measured again only when it comes beside the one in front, wakes or sleeps; whether the pager rests on the leading page is derived too.
- A ZStack holding a `.cutout` is marked by the runtime (`.bl-holds-cutout`, `marks.ts`) instead of the stylesheet asking `.bl-z:has(.bl-cutout)`: a `:has()` on a ZStack restyles it on every change below it, which the stylesheet's rule against it (`marks.test.ts`) forbids. Its layers keep their written order as before.
- On the DOM a `VirtualList` without `.stickyIndices` builds no computation per row to watch whether the row is pinned.
- On the DOM a region (a branch, a list) that follows another region's end shares it as its start, and a list's row that is one element has no markers: Mention's feed carries 934 empty marker texts where it had 1,305, and 449 fewer nodes.
- On the DOM the bottom bar's fold on scroll reads no scroller's height during a scroll: it is read once and kept by a `ResizeObserver`, so a scroll event no longer lays the page out again to ask it.
- On the DOM the stylesheet asks no `:has()` of the structure the runtime built: a ZStack around one screen, a stack with a Spacer, a child that grows or is the column's width, a stack above a scroller, the root's view and its host, an open drawer, an EmptyState's hidden text, a bare tab bar, an empty command list and a dialog's title over its message are classes the runtime sets after the build (`marks.ts`). A `:has()` over an inline style or `hidden` made every animation frame and every row restyle the whole document: on the Pixel, Mention's idle feed went from 300 ms of style in 5 s (25,900 elements restyled) to 60 ms (about 490), and three touch flings from 830 ms of style to 330 ms (p95 frame 33 ms to 25 ms); the pages are drawn the same, box for box. A screen's toolbar writes `data-toolbar` only when it changes.
- The drawer's look test (`chat-shell-same-drawer.test.ts`) matches the stylesheet's rules once per element instead of once per property and `var()`: the suite went from 56 s to 2 s, and the web runtime's whole jest run from 72 s to 9 s (ts-jest's type-check costs under half a second of it, so it stays).
- `PhoneInput`'s and `CountryFlag`'s country tables (146 KB) load with the first field or flag that draws them, never with the page: a flag holds its box until its table is there, and the field's list follows the table when it arrives (`loadCountryData()` loads them ahead).
- The web reads the device's locale and time zone once (`currentLocale`, `currentTimeZone`), and again only after the browser's `languagechange` or the page coming back to the front: each call made an `Intl.DateTimeFormat`, and every date a feed row formatted asked, 45 ms of a Mention page's first load on the Pixel.
- `Image`, `Avatar`'s picture, a `Video`'s poster and a chat's photos load once they are near the viewport and decode off the main thread (`loading="lazy"`, `decoding="async"`): a feed's pictures below the fold no longer compete with the first screen's.
- `VirtualList` keeps what it draws only for the rows near the screen: a row two screens away gives its content back (its nodes, listeners and computations) and holds the height the browser's observer reported, and draws again when it comes near, a few rows a frame, in the flow of the document (no scroller of its own). A page of rows the app read lands over frames instead of one long task; a row or two (a chat's new message) still draws before the frame, and so do the list's first rows, a pinned row and one holding the focus.

### Documented

- ADR 0015 says what each former button-like piece now is as a Button configuration (FAB, Chip, segmented control, bottom bar tab, dialog
  close, toast action and close, error retry, a text field's actions, code copy, tile remove, breadcrumb `…`, date picker arrows, video and
  media viewer controls), which controls stay their own `<button>` as other concepts, and the guards that hold it.
- The package description and keywords present Bloom as a declarative language for apps (Android and web today) and label the React Native kit and the `react` target as a legacy runtime. No name, version or export changes.
- `docs/glass-material.md`: the one glass material on each runtime, its budget (nothing runs at rest, one backdrop an island, GPU only),
  how it is measured on a phone, what was taken from Kyant's Backdrop, Kotlin's Liquid Glass page and Liquid Glass UI, and the options
  proposed for it (lens refraction, a 45° rim, a press light, a light sweep). A test holds that no glass schedules frames or animates
  forever at rest (`glass-idle.test.ts`).

### Fixed

- An `Action`'s press on the web is its own: it no longer reaches a pressable around it, so liking, reposting or sharing a post in a feed no longer also opens the post (the row's `.onPress`), as on Android.
- Android has the glyphs Oxy's account center draws (`star`, `mail`, `key2`, `deleteBin`, `errorWarning`… 31 of Bloom's set).
- A `TextEditor`'s `.invalid`, `.autoFocus` and `.maxLength`, and a `Text`'s `.selectable()`, on Android.
- A member named `field` read in a getter is the member (`this.field`), not Kotlin's backing field.
- Android: `.autoFocus()` takes the focus once, when the field's screen first shows it (kept with the screen's saved state): a field that leaves the composition and comes back (a list's first row scrolled away and back, a toolbar drawn again) no longer opens the keyboard again. `TextField`, `Search` and `TextEditor`.
- Android: a `Video` under `.frame(maxHeight:)` takes the media's own width under the ceiling (the ceiling times its ratio, never wider than its parent), as the DOM's: a tall video is narrow, not a full-width box with black bars. The ratio is `.aspectRatio`'s, else the video's once Media3 reports its size; one layout pass.
- The `filter3` glyph on Android.
- `bloom build android` never hands back the previous APK: the generated project asks Gradle to hash its inputs as each build starts (`org.gradle.vfs.watch=false`), since Bloom writes the sources just before it runs Gradle and the watcher of a daemon kept from the build before missed those writes (a changed program built "up to date"). A test builds twice with the program changed in between and holds the two APKs to differ.
- Each shrunk Android build keeps its R8 mapping beside its APK (`<Name>.mapping.txt`) and under its map id (`.bloom/dist/android/mappings/<id>.txt`, the id a crash's frames carry), so a crash of any installed build can be retraced.
- On Android a colour role held as a value (`let tint: ColorRole`, `LegalPolicy(tint: .success)` in a constant) is the role
  (`ColorRole`), as the DOM holds its token, and its colour is read where it is drawn (`.background(tint)`), in the scheme
  drawn there: a constant of the program can hold one outside any view.
- `.onLayout { event in … }` on Android: the view's frame in its parent after each layout that changes it
  (`event.nativeEvent.layout`), as the DOM measures it.
- The glyphs Oxy's trust center draws (`trophy`, `leaf`, `fire`, `flag`…), and the filled twins `star`, `mail`,
  `accountCircle` and `speedUp` select as on a tab.
- Android: a screen whose overlaid top toolbar is over media (`.topToolbarPlacement(.overlay)` with `TopToolbar(…).tone(.onImage)`) draws its first view (a profile's cover, a reel) from the window's top, under the status bar, edge to edge, as the web's page under `viewport-fit=cover`; the toolbar over it keeps the status bar's room. Its glyphs and the status bar's are light while a cover or a video is under the row, the theme's again once the screen's sticky row docks (or the page has scrolled the row's height). The tone may be chosen by a condition.
- Android's FAB rounds its glass at 17 of its 62 (27.4 % of the bar's height, Mention's on `main`), not of the large rung's 52: a Button may
  take a height of its own, its corners following it.
- Android lays out the first frame as the last: a screen's bottom toolbar and a scroll's pinned view (`.safeAreaInset`) are measured before the content that keeps clear of them, in the same pass (their room was told after layout and reached the content a frame later), and Tabs' indicator stands under the chosen tab from the strip's first frame.
- `Viewport` on Android answers for the window the app is drawn in (the activity's configuration, as the app's root composes with it), not the display, from the first composition, and follows a rotation, split screen or a resized window (it read the width once, at launch, and never again).
- Android: a frame's bound of `Length.full` (`.frame(minHeight: .full)`, CSS's `min-height: 100%`) is the whole room the parent gives, and none where that room is unbounded (a scroll's content), never a least side of `Int.MAX_VALUE`: Compose threw `Can't represent a width of … and height of 2147483647 in Constraints` at the first frame, which closed Mention's app as it opened (BloomUI's Sidebar in the drawer, its list inside its ScrollView).
- Android draws what BloomUI's `Sidebar` and Gemies ask of it: `.accessibilityState(selected:checked:disabled:)` as the view's
  semantics, `.foregroundStyle` on a `ZStack`, `.frame(width: .fit)` (CSS's `fit-content`), `HStack(alignment: .stretch)`, a
  button's `.colors(background, foreground)`, a token type written as a value's (`let rowLabel: Font` is a `TextStyle`,
  `ColorRole` a colour), modifiers on a view a value's closure draws (`mode.icon(.md).frame(…)`) or a function returns
  (`IllustrationView(…).frame(…)`), and an implicit member of a module the file does not import (`.docked`).
- A `ScrollView`'s `.refreshable { await reload() }` is pull to refresh, refreshing until the action returns; a button's
  `.stopPropagation()` is Compose's own; `EmptyState`'s `.action(c ? none : Button(…))`; an `Admonition` of several views.
- Kotlin the emitter wrote and kotlinc refused: an `Int` passed to a static an implicit member names
  (`.milliseconds(WELCOME_EXIT_MS)`), a `var` or `@State` that starts as one case of an enum with payloads, a `return` in
  `.onChange` or `Task { }`, `Date`s compared, and a map write whose value has `?:` in it.
- Android imports another module's type by name only where one module declares it: Gemies' two `SettingsPage`s are each file's
  own again. A view a builder holds in a `let` is declared as a value only where the builder reads it as one. A glyph named with
  `Line` selects as its stem's `Fill` on a tab (`checkboxCircleLine`, `checkboxCircleFill`).
- Android: a function that returns a `Length` (BloomSocial's `storyCardWidth` and `storyCardLead`: `"80%"`, `"1/2"`, `"44"`, `.full`) is Kotlin's `Any`, what `.frame` takes, not the runtime's `Length` object, so a percentage or a fraction returned from it compiles.
- Android: `Video(player:)` takes `.muted()`, `.loops()` and `.autoplay()` as `Video(url:)` does (the web always did): Mention's Watch page autoplays its player again, and a kept player (the media dock) plays on off screen.
- Android: `x.squareRoot()` of the standard library's computed property (`var squareRoot: Double`) reads it, as the web does (`.squareRoot` was a call of a `Double`, and BloomSocial's story canvas did not compile).
- Android: `Button(action: f) { Label("12", icon: .like) }`, `Label(_:icon:)` and `Toggle("Sync", isOn: $on)` (with `.description`) are drawn as BloomUI's lowering draws them on the web, a quiet button of the icon and the text, the icon beside the text, and a row of the title and the switch; the Demo example compiles on Android again.
- Android: `ListItem` and `GroupedSectionItem` take `.onLongPress { … }`, a hold on the row as one gesture with its press (a hold runs it and not the tap); `ListItem`'s `.compactPadding` is a length of the space scale (a token, points or an app's length token), as the spec types it, not a whole number. Gemies' sidebar builds on Android again.
- Mention's Android app builds: Kotlin the emitter wrote and kotlinc refused, now right — a class's field written through a
  binding (`for part in panel.parts { part.weight = 1 }`), a view held in a `let` or a `@State`, a view chosen or coalesced for
  a view prop (`context ?? RightBar(…)`), a text's runs from a `flatMap` closure and inline Markdown among a spread's runs, an
  `EnvironmentKey` of a builder or a function typed by its default, an enum case named `name` or `ordinal` (`name_`), the
  struct an `init` builds when an import cycle holds a second def of it, record shapes and implicit members of other modules
  imported by name, a file that imports nothing seeing only its own module, a struct two modules declare called with its
  labels, an option given twice (the later), `guard let x = x` of a parameter, and a `return` through an `async let`.
- On Android: `VirtualList`'s `.itemKey` and `.itemType` (items that are not `Identifiable`), a `ScrollView`'s `.onEndReached`,
  `.scale(.swell)`, `.allowsHitTesting`, `.sticky()` on a view value, `.panelGap` as the web's own, a spinner's
  `.foregroundStyle`, `.aliaLight(none)`, an avatar's size as a value (its diameter), `Navigation`'s `HistoryEntry` and
  `NavigationHistory` coders, and the glyphs Mention and Oxy's files draw.
- Android draws what Mention's app asks for: `MeterRing` and `ProgressRing` (the share as an arc of a circle, `.size`, `.thickness`, `.tint`, `.trackTint`, `.backdrop`, `.valueText`, `.decorative`), a bottom toolbar's `placement: "inline"` (in the flow, as `inset`), `TextEditor`'s `.focused($on)`, `.font` and `.weight`, a `Spacer()` outside a stack (a ZStack's layer), and fourteen more glyphs (`calendarEvent`, `fileGif`, `emotionHappy`, `barChartHorizontal`, `listCheck3`, `draft`, `tv`, `box3`, `arrowLeftRight`, `cloud`, `wallet3`, `qrCode`, `shoppingCart`, `tools`, `fileList3`).
- The Kotlin backend compiles what it refused or wrote wrong: a `let` of texts mapped one per element and spread into `Text(..parts)` is that text's runs; `$draft.text` of a struct's `@State` writes the state's copy; a function's `-> View?` given to a view prop is the lambda that calls it; an app's length token where a `Double` is taken is its points, and its leading token a line height; a `Space` prop only a frame reads may be a fraction (`"55%"`); `enum X: String` with no raw values written has them; a class's private field one of its static functions names is reachable from it; `.keyboardTaps` on a scroll is Compose's own behaviour; a suggestion's handler is typed through `selectedAt`; an app that imports BloomUI's ChatComposer takes its names from that module, not the runtime's copy.
- Android draws a `TopToolbar` where it is written (`.inPage()`, a sheet's own bar, a function that returns the screen's),
  and a screen's `.topToolbar(toolbar())` from such a function; `.testID` and `.safeArea(false)` on the bar.
- `AiChatShell`'s `rail` and `railWidth` (the docked sidebar's narrow form), `paneGap` and `pageMaxWidth` (the docked page's
  room and widest, the column and the page centred together), as the DOM's `chat-shell.ts`, on Android.
- `.bottomToolbar(footer, { scope: "panel" })` on a view value, and a held view as a bottom toolbar; `AvatarGroup`'s
  `.layout(.cluster)` (the runtime drew it, the emitter refused it); a `return` after an `async let` in a nested block of a
  function that returns nothing.
- Android reads a view call as the checker does: a view of a module the file cannot see under a node's name (Mention's route
  `Search` beside Bloom's) leaves the file's `Search(…)` the node, with its `.label`, `.onClearText` and `.onSubmit`.
- Android draws a view a value holds (`slide.content`), an optional one with its fallback (`header ?? VStack {}`), a view chosen
  by a condition handed to a node (`Button(open ? Icon(.close) : Icon(.menu))`), and `.foregroundStyle` on a view of the app.
- `SettingsSelect` takes choices whose `value` is any value its binding holds (`{ value: order, label: order.label }` of an
  enum), and a `defineTokens` space token may be a share of the parent (`"55%"`), on Android.
- Android plays `.keyframes(track, trigger)` and `.animation(timing, value)` as the DOM does: a track plays its property from
  `from` through each keyframe (its own duration and curve) each time the trigger turns truthy, over the view's own opacity;
  a timing transitions the view's opacity and, with a value, the size a change of that value gives it, the content laid out
  in the size it shows. An app that imports `Animation` links the module and its `bloomMotion` (none plays while the
  system's animations are off). Gemies' welcome compiles for Android.
- Android: `.onLongPress { }` on a `Button`, `FAB`, `Row` or an engagement `Action` is the node's own hold, as on a `ListItem` and a grouped section's row: one `bloomNodePress` for all of them (Compose's `combinedClickable` with the platform's haptic, never also the press). The emitter passed it as a parameter those nodes did not have, so the Kotlin did not compile. A menu's `Item` (and any node that presses as itself, for `.onDoubleTap`) reports it as uncovered instead.
- Android: a `-> View?` function gives back the lambda that draws its view, or `null` for none, so a caller tells the two apart: a profile's `storyAvatar: storyRing()` is none when the account has no stories, and `if let story = storyAvatar` no longer took the story branch and drew nothing in place of the avatar. Drawn where it stands, the call draws its view when it gives one (`f()?.invoke()`).
- Android: a screen that holds a list that pages (`.scrollTargetBehavior(.paging)`, Mention's Clips) is not wrapped in the screen's own vertical scroll: each page is the screen's height, which that scroll made unbounded, so the reel drew no page and played nothing.
- On Android a `TextEditor` with a background of its own (`.background(…)`) draws no field chrome (no rounded clip) and, outside a composer's pill, no field insets, as the DOM draws it: a composer's body text sits flush in its column instead of 12 / 8 in.
- Android: a tab page kept but out of sight (not in front, nor beside it while a finger moves the pages) keeps its composition and state and is neither measured nor drawn; Alia's light travels only on the screen in front (each step was a frame of the window, its GPU time, for a light nobody saw).
- Android builds Mention's payments and share: `Text(…).underline()`, `Action(…).count(…)` of any number (a balance), the standard library's `ShareOutcome` the only one (the runtime's own is `ShareResult`), and a view's method called with a default left out and a trailing closure fills its own parameter (`sectionHeader(title, action:) { … }` past `heading:`).
- Android builds Mention's settings: the standard library's `Appearance` (the person's light, dark or system scheme) is linked, `Loading().style(.inline | .top)` is drawn (in the line's flow, or a band twice the spinner's height), the network status no longer reads its stop function as `registerDefaultNetworkCallback`'s trailing lambda, and a closure that awaits where no `async` function is expected (`.onPress { await load() }`) runs as a task of the view's scope, as the web's promise starts by itself (a `let`'s closure stays an async function of its own).
- Android: a build to try (`bloom build android`, `bloom run android`) is shrunk and optimized by R8 as the store's is: Mention's APK goes from 21.6 MB to 9.8 MB and its dex from 44 MB to 9.5 MB, and Compose runs without its source-information and trace calls. It is profileable from the shell (Perfetto, simpleperf).
- Android: every app carries a baseline profile of Bloom's runtime and its own code (`app/src/main/baseline-prof.txt`), so ART compiles them ahead of time at install instead of interpreting a screen's composables and compiling them while it scrolls. `bloom run android` hands it to ART after `adb install` (which compiles nothing) through profileinstaller and `cmd package compile -m speed-profile`.
- Kotlin: a class's `private var` that owns its array or dictionary (copy-on-write's owned fields) is mutable storage written in place: `self.dark[i] = v` is one store, not `dark = dark.replacing(i, v)`, a copy of the whole list per write. Drawing a QR code (Oxy's sign-in falls back to one) froze the app for 6 s and churned 230 MB; a read that escapes still copies.
- Android: the app's string catalogs are read when a lookup first asks for their locale, the reader's language and English off the main thread as the activity starts (all sixteen of Mention's, 4 MB of JSON, were parsed on the main thread before the first frame).
- Android: an HTTP reply's JSON body is parsed on the IO thread it was read on, and its decode reads that document instead of parsing the text again on the screen's coroutine.
- Android: the image cache holds a fifth of the heap, as Coil's, instead of 24 MB (five pictures at a phone's width), so a scroll back up finds its pictures decoded.
- Android: a `NavigationStack` hands its tab pages and pushed screens the same drawing and saved-state functions across its recompositions (a push, a tab chosen, the app's root drawn again), so the pages skip: a new lambda at each recomposition drew every kept page again, 40 ms a push on Mention (Home's feed, Clips and the profile recomposed for a change none of them read).
- Android: a list's sticky row (a profile's tab strip) is drawn above the rows that scroll under it: moved down in its layer to pin below the floating toolbar, it was covered by the rows laid out after it (a pinned post's "Pinned" line over the strip).
- Android's tab pager: the page a swipe settles on is the tab chosen again. The settle compared the pager with the tabs of its first frame (Mention's Profile becomes a page once the session says who the reader is), never matched again, and the tab chosen stayed Home whatever page was in front: the bar's plate on Home over Notifications, a press on Home doing nothing, the wrong page's videos playing. The pages changing under the pager keep the tab chosen in front, and a settle a finger made ticks.
- Android: a tab page writing another address of itself (Clips following its reel, `replace(href: "/clips/<postId>")`) stays the tab's page, shown in place with the bar under it and swipeable to its neighbours; it pushed a Clips screen with Back and no bar over the root at the reel's first swipe. Only a push opens a clip as a screen of its own.
- Android: a horizontal swipe a page's own scroller started (a carousel, a strip of chips, a profile's tab strip) is that scroller's to its end, its leftover and its fling included, as ViewPager2 decides at the touch; the tabs paged in the middle of it, and a carousel's fling at its end flung them to the next tab. A swipe no scroller of the page can take still pages them, and a tap always reaches what it lands on.
- Android: with a leading page (a camera before Home) the reveal drawer's edge drag yields to it, so the drawer is its menu button's alone and never races the pager for one finger.
- Android: a top toolbar's trailing controls never run past their room. They are measured from the trailing edge, so the controls at the edge keep their size and one before them that grows (Ask Alia reading a suggestion) takes at most the room left, never drawing over the title or the leading controls.
- Android: a `BottomSheet` a helper function builds and a `.sheet` presents (`{ accountSheet(…) }`, Oxy's sign-in) draws its content; it was drawn empty, a sheet with only its handle.
- Android: `bloom build android` and `bloom run android` build an app that is not debuggable (`-PbloomDebuggable=false`), so it runs at the speed it ships at; `bloom dev android` keeps it debuggable.
- Kotlin: `max(0, seconds)` of a `Double` widens its `Int` arguments (Kotlin's `maxOf` takes no `Long` beside a `Double`); the `history` and `toolsFill` glyphs.
- On Android a `.when(…)` variant's background is drawn over the view's own, inside its corner, as the DOM's one element
  takes the variant's background in place of its own: a sidebar row's hover wash covers its resting fill (it was drawn
  under it).
- Android: a view value takes `.onPress`, `.role`, `.label` and `.glassID` as a node does (`content.glassID(id, scope).role(.button).label(name).onPress { … }`, BloomSocial's `StoryTileButton`): its press, role and label on the box around it, read as one element, inside the glass source a presentation unfolds from. The Kotlin backend refused the first three, and `.glassID` named a modifier the runtime does not have.
- Android draws every glyph of Bloom's set, by every name the language gives it, as the web and SwiftUI do: `Icons.kt` is the whole set (`scripts/icons.py`), not a curated list that an app's new glyph (Watch's `playList`, `userFollow`, `pause`, `shuffle`, `skipBackFill`, `skipForwardFill`) left as an `Unresolved reference` in the generated Kotlin. A test holds every glyph of the set to be on Android. `scripts/glyphs/` is gone.
- AppShell's overlay drawer is a layer of a ZStack over the page, there only while it is open, the sidebar at the leading edge by `.layerAlignment(x: 0, y: 0)`: no `.position` or `.zIndex` places it by a number (the B0508 warnings every app that uses AppShell saw), and a reveal drawer's shell draws no ZStack.
- A `ButtonGroup` only arranges Buttons: its island is exactly as high as a Button alone where it stands, and a group of one is the Button
  alone. In a top toolbar the island was a fixed 44 while the bar's glass circles are the floating size (36 under a fine pointer), so Mention
  Home's notifications in a one-button group stood 8 px taller than Search and the menu beside it. The group now stands at the control
  scale's size (`--bl-group-h`: `md`, the floating size in a top toolbar, `.size` otherwise), and a Button in it keeps all its own geometry
  (its width, square or circle, padding, label inset, glyph): the segment rules that redrew it (a width of the group's height, a labelled
  segment's 12 with no label inset, a second copy of the body rule for a menu's button) are gone; the group takes only the body (one island
  for all) and the target's edges segments share. The video player's grouped controls are the same glass Button as its play island.
- A Button's height for its shape's corners is `--bl-btn-height` (it was `--bl-btn-h`, the palette's hover fill, which the size rule
  overwrote: a squircle or rounded Button lost its corners and a FAB beside the bottom bar its hover). An ActionBar in a ButtonGroup (a video
  page's like | downvote) is a segment of the island: no bleed past its rim, the group's height, its action the room a Button's label has.
- `FAB` is 62 whatever its shape (`--bl-control-fab`, the bottom bar's height) and rounded 17 by default (`.shape(.rounded)`, 27.4 % of
  the height, Mention's compose button), on the web and Android; a rounded Button's corner is that share (`--bl-btn-rounded`).
- On the DOM an icon-only button (`.iconOnly()`, or one icon as all its content) is the kit's square (`isSquare`): as wide as it is high with no side padding, and round under a finger inside its 44 target, as a circle button is; it was a pill as wide as the target. A button told to fill or grow keeps its width.
- A callback a node keeps is called through when the compiler hands it as a getter (a handler that reads
  state): `VirtualList`'s `.onEndReached` loads the next page again (it only read the function before), and so
  do `.onSubmit`, `.onClearText`, `.onDismissed`, `.onDismissAttempt`, `.onLinkPress`, `.onClose`, `.onLoad`,
  `.onError`, `.onBack`, `.onResize`, `.onMove`, `.onResizePair`, `.onToggle`, `.onPressDay`, `.onReorder`,
  `.onDragChange` and a menu's, a command's and an action's `.onPress` (`callback()` in the runtime).
- A `Dialog`'s `.scrollable()` is its own option on the DOM: its body scrolls what is taller than it, and
  `.scrollable(false)` cuts it at the dialog's edge (before, it warned that it did nothing).
- `AiChatShell` keeps the sidebar's room itself, as the kit's reveal host did: in the drawer the sidebar sits 12 from the window's top and bottom (and the device's bars) and 6 across, in the 272 the page slides by, on the web, Android and iOS; docked on the web its top and foot line up with the page's card (the pane's gap). A sidebar no longer pads itself for the shell.
- The page's `#root` has no inline `height:100%`: a root that fills the window says so itself (`#root:has(> .bl-fill-h)`), and a document page grows with its content.
- BloomUI's `DeckState` saves (and hands `onSave`) only a workspace that changed since it was last saved, loaded or applied: a panel's navigator reporting the history it was restored with, or its scroller the places it was drawn at, no longer saves, so drawing the Deck never writes (Mention's web sent `PUT /deck` on every page load).
- `bloom dev web`'s problems panel blocks the page only with its pill (collapsed) or its panel (open): its host and box take no press (`pointer-events: none`), so the box's gap, the status line over the pill and any room the host takes are the page's.
- `bloom dev web`'s problems panel starts with the pill alone on every load: a reload keeps the filters and the pause, never whether the list was open (a sheet left open on a phone took the page's taps after each reload). A new error never opens it on a phone width (the pill pulses; a wider window still opens it when the app could not start), and a press outside the panel puts it away, as Esc does.
- A screen's colour in a dialog (`.colorPreset(…)`, `.seed(…)` on a dialog's screen) colours its dialog, its panel's material and its bar with it, as the kit's `DialogFrame` `colorPreset` did, and the page behind keeps its own: it coloured only the screen's content, the panel in the page's colour, or the whole page.
- A web page preloads its title face with its text face: each cut of the display family (`--bl-font-display`), so a large title or a toolbar's title is never drawn in the display face's serif fallback first and then swapped.
- An avatar group isolates its faces' stacking order (`isolation: isolate`): the overlapping faces no longer rise over a sticky bar the group scrolls under, so a sticky view needs no z-index of its own.
- At the end of a page whose panel has a bottom toolbar (the sign-in banner) the last post is no longer under the fade. The room the scroller keeps clear of the bar is the length of the bar's own fade (72, from the token, it was 16), and in the document layout the content no longer carries a foot mask: the bar is in the flow after the content, so nothing runs under it at the end, and the mask erased the last 146 of the page.
- The bottom edge's fade is 72 long (it was 48, then 96): 48 trailed off in a faint tail and read as ending too late, 96 reached too far up over the posts.
- In the document layout a bottom toolbar's edge layer now carries the surface, so what runs under an opaque bar (the sign-in banner) fades into the bar instead of ending in a blurred band against its hard top edge. A bounded host (a Deck's panel, the compact pane) already did it with a mask on the content's view.
- The bottom edge (a banner, a composer, a tab bar) fades what runs under it over 72 on the smoothstep the top edge uses, flat at both ends, instead of 48 on a ramp that spent its last fifth going from 0.2 to 0 and read as a gradient that ended too late. In the document layout the top and bottom toolbars are now under the card's veil, which cuts the card's rounded corners at the window's edge, so an opaque banner no longer shows its square corners over them.
- The chat shell's page now publishes its fill as the surface a view in it is drawn on (`--bloom-surface`, as a card panel does), so a pinned tab strip, the toolbar that docks with it and a bottom banner are the page's colour in the compact and the docked layout, not the darker colour behind the page.
- DOM: the chat shell's page frame (the pinned card's `::before` and its veil) takes its gap, radius and fill from the shell's own state in every host, not only in the document: no gap and no curve while a narrow window's drawer is shut, the card slid aside while it is open, the card beside the docked sidebar from 768. In a bounded window (`app-shell-bounded`, the compact page of `AppShell(drawer: .reveal)`) the page kept the 12 px default and no curve, which drew a band of the window's colour above its toolbar and below its tab bar.
- DOM: a screen's colour claim lands where the screen is NOW. One observer of the page's structure re-targets every live claim when the tree changes, so a claim made
  before its screen was in the page, or whose stack is moved (a Deck switched on or off), follows it; outside a Deck every view around the screen that has a colour of
  its own (not only the app's root view) takes the colour, and gives it back when the claim leaves. The chat shell's pane fill is made again inside each colour scope.
- DOM: a screen's `colorPreset`/`seed`, outside a Deck, now reaches the whole shell. The claim was laid on the page (its background) but not on the
  app's root view, which holds the shell's own scope (`.colorPreset(.blue)` on the app) and hid the page's colour from the sidebar, the bars, the
  buttons and the right rail: a profile in `amethyst-current` showed a lavender page around blue controls. It ends with the screen as before.
- A colour token at an opacity (`.background("primary/10")`, `.foreground("foreground/50")`) is painted on the DOM: the role's colour at that percent over nothing (`color-mix`), as Kotlin paints it with `.copy(alpha:)`. It was written as an unknown colour and painted nothing, with `bloom check` reporting no error.
- A DOM view reads the remaining top safe area after the application’s connection notice consumes it.
- The welcome deck (`SuggestionStack`) on the DOM scrolls its last card fully above the composer: its magnetic snap ended where the deck
  ended, under the screen's bottom toolbar, so the last card stayed behind the composer (and the tab bar on a phone). The stage's end
  now reaches past the last card by the column's gap and the content's bottom inset the host derives (`--deck-foot`: the screen's
  `--bl-chrome-bottom`, which holds the composer's height its toolbar publishes and the frame's gap, plus the room held over a tab bar,
  `--bl-tab-bar`); the deck measures nothing. Measured on a Pixel: 24 px between the last card and the composer at 412 and 1440, in
  Gemies' tab and in Ask Alia's sheet.
- `.underlay(view)` reaches the same inset under its page (a negative bottom margin): at the end of the scroll, where the page ends above
  the composer, Alia's ambient field still sits on the foot of what is in sight, with no empty band under the composer.
- A docked `AppShell` on a wide window (768 and up) holds no room for the bare tab bar it does not draw: `bl-tabs-bare` won over the wide
  window's `--bl-tab-bar: 0`, so a screen's bottom toolbar (Gemies' composer) floated 100 px above the panel's foot and covered the end
  of what scrolled under it. It stands at the panel's foot again, as the original's `PageFooter` did. A sheet's screen holds none either.
- The mark a pinned row carries to dock its screen's toolbar now has the class its rules select it by. Without it the mark had no box and no timeline inset, and a profile's toolbar sat half docked (a fill at 0.35) on arriving, instead of transparent until the tab strip joins it.
- The mark that docks a screen's toolbar with a row its list pins now sits in the flow just before the row's content, not inside the sticky box: a view timeline never sees a sticky box's descendant leave, so its range ran to the end of the list and the toolbar never fused with the tab strip. A list's pinned row is `display: contents` (`data-pinned`) and its content is what sticks. A view pinned with `.sticky` holds itself and docks nothing.
- On the DOM a list, a scroll view, a full-width view and a full-height one fill their room through any number of the boxes that draw no box around them (a Group, `TabContent` and each tab it keeps, a navigation stack, a link, a context menu, an EmptyState's content), from the first frame. A stack tells each child how it fills as the values of the properties that do it (`--bl-w-self`, `--bl-w-grow`, `--bl-h-self`, `--bl-h-grow`, registered as not inherited) and a box that draws no box hands its children what it was told, so no rule asks the parent's kind through a fixed number of Groups any more. Mention's Home drew its tab strip and its feed's skeleton 148 px wide on a 412 px phone (205 px in an 850 px panel) until the posts came, because its list sat in a ZStack through `TabContent`'s two boxes and was as wide as its widest row: it is the column's width from its first frame now, loading or loaded. A list is greedy as SwiftUI's is (it widens the stacks around it, and fills a `.leading` column), a full height passes through a Group as a full width does, and the structural marks read a stack's children through its Groups. `layout-writers.test.ts` keeps the classes that say how a view fills its room to the three modules that write them during the build, and `ui/checks/first-paint-width.mjs` measures a page's screen, tab strip and list every frame from the first on a real browser.
- A flexible frame (`.frame(maxWidth:)`) is centred unless the view says its own alignment (`.alignSelf`): then that alignment places it, so an app no longer resets the frame's automatic margins to keep a view at its column's start.
- DOM: a view that asks for the full height (`.frame(height: .full)`, `.frame(maxHeight: .full)`) fills the room its column has left, the row's or
  the cell's height, and every stack around it does too, up to one with a height of its own (`bl-tall`, as `bl-wide` does for the width). A screen
  whose content fills the height is its host's height (the window, a Deck panel, the compact pane), and a scroller that fills the height keeps its
  own scroll there instead of joining the screen's flow.
- DOM: a paging list (`.scrollTargetBehavior(.paging)`) fills its box, each row a page the list's height snapped one per fling, and
  `.scrollPosition(id:)` goes both ways on it, as on Android: the page it settles on is written, an id the app writes is scrolled to (Mention's Clips).
- DOM: a dialog opened without a keyboard (by a pointer, or by an address such as `/settings` on load) focuses its panel, so no control draws a focus
  ring; opened from a key it focuses its first control as before.
- A view that takes the full width (`.frame(width: .full)`, `.frame(maxWidth: .full)`) makes the stacks around it as wide as they are offered, as SwiftUI's and Compose's stacks are, up to a stack with a width of its own. Before, a `.leading` stack on the web hugged its children, so a full child was only as wide as its siblings' text (Mention's profile header: 433 of a 620 column).
- A row that scrolls across inside a screen (`ScrollArea` with `.axis(.horizontal)`: a post's attachments, a row of chips) scrolls again: the rule that puts a screen's lists in the flow of whatever scrolls the screen (`overflow: visible`) now leaves horizontal scroll areas their own scroll.
- A hover card's trigger is never wider than the room it is in, so a post's name and a long handle shrink and end in an ellipsis instead of running over the time and the menu beside them.
- The DOM's `Image.onLoad` hands its closure the picture's own size, `{ width, height }` (the `<img>`'s `naturalWidth` and `naturalHeight`, again for each source it loads), as the spec's `ImageLoadHandler` says; it called it with nothing. A picture with no size of its own is laid out at its own proportions with `.aspectRatio` from a state the closure writes. A picture with no intrinsic size (an SVG without one) reports nothing, and `.onLoad(undefined)` no longer throws on load.
- `.link(href)` on the DOM: a selected link (`.accessibilityState(selected:)`) is `aria-current="page"` on its anchor, and a linked view whose address goes away gets its tab stop and role back (it kept neither).
- DOM: a menu (and a context menu, and a select's list) no longer stops what is under it from scrolling. The anchored surface laid a transparent `position: fixed; inset: 0` layer over the page to catch the press outside, and that layer took the wheel and the touch away from a scroller that is a panel's column (the Deck's, the compact shell's): with a menu open the feed would not scroll. Nothing is laid over the page now (as `FloatingPanel`'s non-modal path does it): a press outside, a `pointerdown` in the capture phase on the document, closes the innermost surface and its click goes no further, Escape and Tab are unchanged, and the panel stays attached to its anchor, placed again once a frame while anything scrolls (never closed by a scroll). Dialogs and sheets stay modal: the page under them is inert and locked.
- DOM: a colour scope inside another is drawn in the nearest one. The paints a scope bakes for what it holds (`:where([scope] .bl-surface)`, `[scope] .bl-button…`) were rules of
  equal specificity in every scope, so the one injected last won, not the nearest; they are written inside `@scope (root)` (proximity ranks the nearest root first when
  specificity ties; a browser without `@scope` keeps the old rules).
- DOM: a scheme set with `.colorScope(.dark)` or `.light` switches the material's optics (the surface filter, the edge light and glow), which cannot be a `light-dark()`: the page
  sets them for each `data-bloom-scheme`, a scope no longer re-declares them under the page's, and the dark forms of a scope's rules match a scope that is the page itself.
- No pseudo-element spacer above a scroller's rows: the room a toolbar leaves above them is the scroller's own padding again. A pinned row's sticky `top` counts from the scroller's content box, after that padding, so a padded scroller (a panel's column, the compact pane, a sheet) says where its pinned rows hold with `--bl-pin-top` (0, the content already starts at the toolbar's foot) and the document's scroller, the window, holds them at the toolbar's foot. The first row of a list is no longer under the toolbar and the strip.
- DOM: a `TextEditor` given a background of its own (`.background(.transparent)`, a post composer's body) draws no field fill, resting outline or focus ring, and outside a composer's pill no field insets, as on Android, where a declared background replaces the editor's fill.
- A short screen reaches the window's foot: the page's root is at least the window's height and what it holds grows to fill it, so a bottom bar sits at the bottom instead of under the last row (Mention's Feed Marketplace with three feeds). A longer page grows past it and scrolls as before.
- The first row of a screen's list was under its toolbar and its pinned strip: the room the toolbar leaves above the rows is a spacer, a pseudo-element of the scroller, and a pseudo-element does not inherit a custom property registered as not inheriting, so its height was 0 while the scroller's lead was 56. It takes its scroller's value with `inherit`. The dock mark has no height and no margin (the lead is in the animation's range), and a bottom toolbar's fade goes out over the last 72 of the document's scroll while the document keeps the original's 16 past the bar, so there is no empty band at the end of the page.
- The welcome deck (`SuggestionStack`) on the DOM folds and fans its cards again: `SuggestionList` had taken the deck's own
  `bl-suggestion-list` class, so a page with the deck kept SuggestionList's rules, whose `display: flex`, `overflow-y: auto`, padding and
  card fill won over the deck's grid, and Alia's welcome drew its cards one under the other, clipped, with an empty gap under the first.
  SuggestionList's panel is now `bl-suggestions` (`bl-suggestions-empty`), and a test fails when a class the deck builds pulls in another
  node's part of the stylesheet.
- `.underlay(view)` sticks to the foot of whatever scrolls the page (the window, a sheet's body, a bounded pane) instead of its top: Alia's
  ambient field stays on the bottom edge of what is in sight, under the composer, while the cards scroll over it, and a sheet shorter than
  the window clips its top instead of hiding its foot (its top margin takes back its height; the page keeps the window's height through
  `.bl-underlaid::before`).
- `SuggestionStack` on the DOM draws its folded stack with each card's own rim (the next two cards show as rounded edges behind the
  first), keeps a card's text through the opening (its cover and detail cross-fade over one stretch, their opacities adding up to one) and
  has a magnetic opening: the page rests at the top or at the stop and never between (CSS scroll snap for touch and the keyboard, which the
  browser resolves in the one animation of its own scrolling; one smooth scroll per turn of the wheel, whose direction picks the end), while
  past the stop the cards scroll freely.
- A tab strip is the strip (its fill and its baseline, the whole width) and the row of tabs in it, which scrolls and fades at its ends. The fade was the strip's mask, so a pinned strip's own fill faded at its ends and the content scrolling under it showed through; now only the row is masked. The tabs are where they were.
- A tab strip is as wide as its container in every parent (the kit's `w-full` strip: the baseline runs the whole width even when the triggers do not fill it), so a screen no longer decides how wide its tabs are. A row the list pins (`.stickyIndices`) and a view `.sticky(.top|.bottom)` pins are now held by ONE rule (`[data-sticky]`, set by both), and a view pinned at the top of a screen's content is drawn on the surface by Bloom, so no screen paints its own strip.
- A screen's pinned strip (a tab strip, `.stickyIndices`, `.sticky(.top)`) stuck twice as far down as its toolbar (112 under a 56 toolbar in Chrome on a phone): the scroller was padded by the toolbar's height and a sticky `top` counts from the scroller's content box, after that padding. The room the toolbar leaves above the first row is now a spacer in the scroller's flow (`--bl-scroll-lead`), so a pinned row sticks at the toolbar's foot in the document, a Deck's panel, the compact pane and a sheet alike.
- Web DOM views draw named typography steps with Bloom's font, size, line height and tracking. Their text follows changes to the step and retains explicit line-height overrides.
- `.accessibilityState(…)` given a state the view computes whole (`percent == none ? { busy: true } : { busy: false }`) sets its ARIA states and reads them again as it changes; it set none.
- A `NavigationPanel`'s stack starts from the history its host holds (`state:`), read once, as its doc says: it read a `history` option no host passes since it was renamed.
- `$unwrapped` takes any function of the value (an arm's own read), as the emitter hands it, not only a runtime getter.
- `paint-engine.generated.d.ts` declares what the bundle exports (it re-exported a module the React kit took with it), so the runtime type-checks; `portable-composer.generated.ts` is what the compiler writes today.
- On the DOM, `Video(player: player)` with the player in a `@State` (and `Video(url:)` with a URL that is not a literal) draws
  that player: bloomc hands the source as a getter, which the view took for a URL, so it drew a player of its own and the app's
  `<video>` never reached the page (Mention's Clips played nothing, a post's video did not autoplay). The view follows the
  getter when it gives another player. A paging list's `.scrollPosition(id:)` writes back the row's key as `.itemKey` gave it
  (a number stays a number), not its string.
- The reveal drawer's card frame (its gap and its curve) eases with the slide (200 ms, ease-out) instead of changing at once: the pane's state is two typed lengths (`@property --bl-chat-frame-gap`, `--bl-chat-frame-radius`) that it transitions with its transform, margin and radius, so the sticky toolbar of a scrolled page, held at the frame's gap, no longer jumps 12 when the drawer opens or closes. CSS only, nothing measured.
- The reveal drawer's page stays over the sidebar while it opens and closes in the document (Mention's and Gemies' narrow window): the document's sidebar no longer takes `z-index: 3` over the page's `1`, so the sidebar's Home pill and New Post no longer paint over the page and its toolbar mid-slide. The sidebar is under the page by their order, as in a bounded window, and the page is one layer (`isolation: isolate`) that holds its own chrome.
- On the DOM a value `.environment(key, value)` computes is computed once for everything under it, and again only when what it reads changes, as SwiftUI's environment holds one: it was computed again at every read, so a value that holds views built new ones for each reader.
- A press in a floating panel (a menu, a select's list, a popover, a hover card) presses nothing it sits in: the panel is mounted in the view
  that gives its trigger its theme, which may be pressable content (a post card in its author's colours), and its clicks went on into it —
  an own post's ⋯ → "Move to lane" opened the post and the menu left with the page. Keys still reach the document (Escape, Tab).
- On the DOM a view that fills the width inside a `Group` in a column is across the column, as one directly in it is: a grouped section of short rows was as wide as its words.
- A disabled `GroupedSectionItem` fades only when it takes a press, as the kit's `Pressable` branch does: a row that does nothing (this device's session, a method already in use) keeps its ink and is announced as disabled. Android now fades a disabled row that takes a press (it only stopped its presses). Web, Android.
- `Video(url:).autoplay()` plays on the web. The pool made the player and called `play()` before
  expo-video's web view had mounted its `<video>`, so the video sat on its first frame with its
  poster gone. A view that draws a player asked to play now plays it once it has mounted it.
- `.keywords(…)` of a `CommandItem` takes strings (the spec typed it as views, so `.keywords("add", "new")` failed to check).
- Keep decorative content visible while excluding it from the web accessibility tree when `.accessibilityHidden(true)` is set.
- DOM: a row pinned under a screen's top toolbar (`.stickyIndices`, `.sticky(.top)`) holds under the toolbar in a Deck panel, a card panel, the compact pane
  and a sheet, not only in the document. `--bl-chrome-top` is now set on every screen with a toolbar (the toolbar's foot in its own scrollport: its height),
  with the document host adding the frame's gap, so one rule set serves every host: in a Deck panel the row stuck at the top of the column, behind the toolbar,
  and the toolbar never docked.
- The DOM stylesheet preserves descendant selectors before a pseudo-class, required whitespace in CSS math, and quoted text when compacted.
- DOM: the top toolbar's dock animation is attached only to a screen that has a timeline (`data-dock`, set where a named `bl-dock-mark` is held in the
  screen's own content), so a screen with nothing pinned has no dock animation and its toolbar is the base style (transparent, with the blur and fade).
  Only a row held in a screen's viewport carries a live mark: the shell's sticky columns, a rail's search box and views held in the toolbar are `hidden`
  marks that name no timeline. A screen whose pinned row is the list's first (the Home, Explore and Search tab strip) is docked at rest by design, as
  the original's `ToolbarDockProvider` is; one whose pinned row is below other content (a profile) is transparent at rest.
- Grouped settings rows on the web keep the leading view, trailing value, navigation chevron and accessible name. Title and description can wrap independently. A wrapping control only activates when pressed. (Its code already shipped in 2.15.0, whose notes left it out.)
- Existing TSX callers using `toElement(View(props))` keep the React host when their view switches to Metro's DOM renderer. (Its code already shipped in 2.15.0, whose notes left it out.)
- Views mounted with the React web host inherit the active Bloom palette, including nested agent colours. Portalled controls follow changes while open. A mounted view keeps its nodes and focus when the palette changes.
- DOM views accept React elements passed into their View parameters, including placeholders and row avatars. Buttons load the paint for the styles and tones the view actually displays.
- Settings selects use 44px touch targets on touchscreens. Trailing controls in grouped rows keep their own alignment when the description wraps.
- The DOM runtime's top toolbar screen keeps a viewport that is not a scroll under the toolbar (its fade and blur are
  for content that runs under it), `.frame(maxWidth:)` is a flexible frame (as wide as its parent offers up to its
  maximum, centred), and a navigator over an enum of plain cases gives the program names.
- `AppShell`'s footer (the signed-out banner) is a bottom toolbar with the default bottom edge, not `scrollEdge: "none"`: the content that runs under the banner is masked by it in the document, a Deck's first panel and the compact pane, instead of showing through the banner's lower part.
- Text rendered directly to the DOM uses Bloom's type ramp for body, caption and title roles, including weight-dependent line heights and letter spacing. As on the React web renderer, an outer text run aligns to the logical start and a nested run inherits its parent's alignment.
- On the web, a top toolbar's `auto` edge (`.scrollEdge(.auto)`, and a toolbar that says nothing) arrives with the scroll instead of being drawn at rest: a profile's header over its banner is its buttons and nothing else until the page scrolls, then the blur (and, on a touch screen, the soft fade of an overlay screen's content) comes in over the first 20px, as the original's `scrim="auto"` does. It is a scroll-driven animation of one number (`--bl-edge-progress`) on the page's scroll in the document and on the screen's outermost scroller in a Deck panel, the compact pane and a sheet, one rule set (`design-tokens/top-edge-scroll.ts`). `always`, `none`, `soft` and `softToolbar` are as they were; a browser without scroll timelines keeps the whole edge at rest.
- Embedded DOM controls sharing a theme and backing surface reuse their paints when opening a sheet or returning to a panel.
- The iOS compatibility renderer uses opaque Bloom surfaces for glass views and grouped buttons when Reduce Transparency or Increase Contrast is active.
- A `.bloom` view's `navigate(…)`, pressed or called, goes through the view's router: a deck
  panel's own on the web, as a TSX handler's `useRouter()` does. It no longer goes through
  expo-router's global router.
  - `useNavigator()` (from `@oxy.so/bloom-language/router`) gives the navigator of the `layout()` or
    `screen()` the view is drawn in, else Bloom's panel-aware `useRouter()`.
  - `navigate(href, params, options, router)` takes it, and it comes before `setNavigator`'s. (Its code already shipped in 2.15.0, whose notes left it out.)
- A press of `navigate(…)` with no navigator above it navigates. That is a tree a TSX app draws with
  `toElement` and no language `layout()`, which is Mention today. Before, it only warned. (Its code already shipped in 2.15.0, whose notes left it out.)
- On the DOM, a press whose `navigate(…)` reads state (a getter, `$r(() => navigate(…))`) navigates
  when pressed. Before, the getter was called and the place it gave was dropped. (Its code already shipped in 2.15.0, whose notes left it out.)
- On the web, a decorated button keeps its outer light as it expands into a matched sheet and as the sheet returns to the button.
- A list row's title is the kit's `body-medium` (14 on 20) on the DOM, not 15, and its supporting text keeps its line breaks, as React Native's text does. Web.
- A menu always fits the window: when a submenu's rows take its place on a touch screen (and when they give it back) it is placed again by
  the rules it opened by (`Floating.refit`), going there on the morph's curve: up from its trigger's bottom when it no longer fits below,
  else clamped 8 px inside the window, its rows scrolling. Before, an own post's ⋯ near the screen's foot showed "Move to lane" in a panel
  that ran off the window. Android decides the same (`glassMenuOpensAbove`, `glassMenuTop`) when it opens and when a level changes.
- A menu (and a select) grows out of its trigger on the web: it sits where the trigger is, its corner on the trigger's matching corner
  (top-trailing for a trigger on the end half of the window, top-leading on the start half), growing towards the window's middle, and up
  from the trigger's bottom only when it does not fit below (`placeFromTrigger`); the morph's first frame is the trigger's rectangle and
  its last the menu's, and closing goes back into the trigger where it is then. It no longer opens under the trigger, where the button
  vanished and the menu appeared elsewhere. A panel whose anchor keeps its presses (a breadcrumb's hover menu) still opens under it.
- A `BottomSheet`'s `.maxHeightRatio(r)` and `.scrollable(…)` draw on Android (`BloomSheet(maxHeightRatio:, scrollable:)`), as on the
  DOM: a comments sheet as tall as its room up to that share of the window, its body owning its scroll. They were refused as
  unsupported.
- `SuggestionStack` on Android rests on its folded or its open end after every gesture, in one animation: a release picks the end from
  its position and its velocity (a flick decides), a page left between the ends is taken to the nearer one, and past the opening the
  cards scroll freely. The container no longer changes height during a gesture, a card keeps its text while it is visible (its cover and
  its detail cross-fade over one ramp) and clips what it holds, so the open card no longer paints over the one beneath.
- A screen that is not the root of its stack nor a tab's page has Back even with nothing under it (a page opened by its address, a screen that replaced the foot with `replace(…)`), and Back puts the root in its place, as the original's did. On the web `dismiss()` and `canDismiss()` follow the drawn Back; on Android `replace(…)` at the foot of a tabbed stack, which did nothing, now opens the screen over the root, and a restored history whose first screen is away from the root does the same.
- The web router keeps the address's fragment when the page opens at a screen (the stack's seeded entries) and when it
  writes the address it is at again: a link that hands a page a secret in its fragment (`/c/1#cs=…`) no longer loses it
  before the page reads `Browser.fragment`.
- `push(href:)` and `replace(href:)` keep the address's fragment (`/c/1#cs=…`): the entry's address carries it, so the address
  bar shows it, a reload (whose saved history holds the paths) keeps it, Back to it brings it back, and `Browser.fragment`
  reads it. `@Environment(\.pathname)` is still the path alone.
- `.onLayout`'s event is the view's frame too: `.onLayout { size in w = size.width }` (as the standard library's docs write it) reads `x`, `y`, `width` and `height` beside `e.nativeEvent.layout`, on the web (it read `undefined`) and on Android (it did not compile: Mention's story canvas and draw tool).
- A package's own strings are its own: `String(localized:)` and `Text("key")` in a package with catalogs look the key up under the package's name first (`OxyServices::notifications.title`), and a build keeps a dependency's entry under its name wherever the app's (or a nearer package's) entry of the same key replaced it, in every locale the package has it. An app's "Activity" no longer shows as the account package's "Notifications"; an app that means to replace a package's string writes it under the package's name. Web, Android and iOS read the key alone where the package has no entry under its name.
- `Segmented` draws the options a function of the program builds (`Segmented($mode, modeOption(.all, …), …)`): the DOM read only options written in place, and a function's option came as a getter it skipped, leaving an empty track.
- BloomUI's `SettingsDialog` on the web frames a page as the kit's settings modal does: its first row 12 under the bar (16 in the narrow dialog) instead of against it, the bar's title 12 from the pane's edge beside the rail too, and the rail beside a page with no title bar of its own, its groups 10 from its top.
- The DOM renderer draws no head for a `SettingsSection` with no title nor description: its `display: flex` outranked `hidden`, so an untitled section kept 8 of gap above its rows (every untitled section of an app's settings page sat 8 lower than the kit's).
- A bleeding sheet (`BottomSheet { … }.bleed()`) at the window's foot ends its content above the device's bottom inset, as the kit's `SafeAreaSpacer` inside the scroll content: the rows scroll under the inset and the last one rests above it (Oxy's account sheet ended 34 lower on a Pixel's Chrome). Web.
- The page under an open sheet or dialog does not scroll on the DOM: the document's root is locked with the body (a hidden body alone does not stop a root that has an overflow of its own), the offset is kept and the backdrop takes no gesture.
- The shell's browser checks run from the new layout (`ui/checks/run-ci.sh` finds the repository's root), and the Deck check reads the main page's scroll place from the document where the window scrolls it (the compact layout, the Deck off).
- A Menu in a standalone web app uses the active trigger button's theme and tone for its surface. Changing or removing the tone updates an open menu.
- BloomSocial's emoji slider sticker on the author's own story stands its emoji at the average of what was sent (Instagram's), instead of
  at the start; the average's mark shows beside a reader's emoji once they slid.
- On the web a tab drawn by `TabContent` is as wide as the screen's column: its box is a Group's (`display: contents`), so a tab that fills the width widens the stacks around it, through a ZStack too. A profile's skeleton was its content's width, centred, while the account loaded.
- DOM: a text of several runs (`Text("a") + Text("b")`, a mention or a link inside a post) under `.lineLimit(1)` keeps one line with its ellipsis: each run wrapped on its own (`white-space: pre-wrap`) inside the text's `nowrap`, so the line broke into several and the text's box cut them mid-line. A run inside a text now wraps as the text does (`white-space: inherit`).
- A quiet Button (subtle, outline or plain, a menu's button too) standing alone in a floating top toolbar's row is one of its glass islands,
  as Back is and as Kotlin's `ChromeButton` draws it (toolbar contract §7): Mention's Explore search and its feeds' + and settings were a
  subtle material circle the page's colour, where the original draws glass. A filled Button (solid, a tinted glass) keeps its fill; a bar's,
  a navigation's and a content toolbar's Buttons keep their style.
- A top toolbar title's second line (`.subtitle(…)`) is the kit's body-2 in the secondary text, 13 on 18 (`TopToolbarBase`'s `subtitle`), on the DOM and Android; it was the 12 on 16 caption, which put a dialog's inline title and its line 3 higher than the original's.
- A `Video` under `.frame(maxHeight:)` stays inside its column again: the stack that hugs it (Mention's media box, `.frame(width: .fit)`)
  is never wider than its own parent and a ZStack's track is that width, not the video's, so a wide video (or one whose shape is not
  known yet, 16:9) narrows to the column instead of sticking out of it; the stylesheet the DOM build ships carries the rule
  (`styles.generated.ts`, which the first fix had not regenerated).
- A video in full screen stays in full screen when its source changes in place (autoplay's next video, a suggestion opened from
  it), as YouTube's does: on the DOM full screen is the player's own box, which a new source keeps (only its `<video>` and its
  metadata change, the up-next card is inside it), and an autoplaying video on screen plays the new source at once; on Android full
  screen and the "on screen" of `.autoplay()` belong to the view, not to one player, and the landscape turn holds until the new
  video's shape is known; on iOS a `Video(url:)` given another address takes a player of its own in the same view (its full screen
  kept) and plays it when the one before was playing.
- A `Video` under `.frame(maxHeight: h)` with no height (and no width, or `.full`) takes the media's own width under that ceiling on
  the DOM: `h` times its ratio, never wider than its parent (or its `maxWidth`), as tall as that width gives, so a tall video is
  narrow instead of a wide box with black bars (Mention's single video). The ratio is `.aspectRatio`'s from the first paint, else the
  video's own once its metadata loads (16:9 until then); CSS from the ratio, nothing measured. `--bl-video-ratio` is now a number.
- A `Video` with `.controls(.automatic)` built by a view (a branch around it) no longer locks the page with "A reactive computation
  keeps scheduling itself": the controls are drawn untracked, so their own state (waiting, the time) never builds the view again.
- A paused `Video` keeps its paused frame on the DOM, Android and iOS: the poster shows only before the first frame is decoded (and
  under a failure's message), never over a video that has played. Android keeps the decoder (and its surface's frame) of a video
  paused in front until another player that starts takes it or the view leaves the front; nothing is loaded again on a pause.
- `.animation(_:value:)` plays a resize from an animation frame, never from its `ResizeObserver`'s callback: a change of the value reads the size it lays out in the next frame, before that frame is drawn, and plays from the size the view had. Started inside the callback, the resize set the view back to its old size there, a change Alia's light's observer (and every other round the view) heard in the same callback, the browser's "ResizeObserver loop" on Mention's Ask Alia launcher.
- `.animation(_:value:)`'s size no longer feeds its own observer: while the resize plays the runtime stops watching the view, so the frames it writes are never answered (the browser's "ResizeObserver loop" error, and Alia's light following every frame of an "Ask Alia" caption change), and it watches again where the view rests.
- A labelled segment of a `ButtonGroup` is its content and 12 on each side (was 8 and the label's own inset), as the original group's segment and the Kotlin runtime's are.
- A button's label around a view that fills the width takes the button's room only when the button itself is full width or grows (ProfileButton's row, `.frame(width: .full)`); any other button keeps its own size and its label's padding.
- A `ListItem` is as wide as its column, and the columns around it as wide as they are offered: Mention's "Who to follow" rows (a nowrap name and a Follow pill) no longer push the right rail's column past its 350.
- The composer's field makes room for its action from the first frame: the CSS sizes the room by the action's button (32, 36, 44 or 56), and the observers that confirm it (the action's room, the add button's) write in the next frame, never inside their callback. Gemies' composer (a 44 action) grew 52 to 60 once measured, under the page and inside Alia's light's and the bottom toolbar's observers, the browser's ResizeObserver loop.
- A labelled button in a floating top toolbar's groups is the bar's control size whatever its chain says, as the kit scopes a floating PageHeader's actions: 36 with its 14 label under a fine pointer, 44 with its 16 label under touch.
- A subtle chip (`.style(.subtle)`) is the kit's subtle variant: the secondary text at rest, and once on the accent's tint with the accent's text instead of the solid fill.
- `FollowButton($following, { label:, followingLabel:, accessibilityLabel: … })` draws its labels on the DOM when a field reads state or the locale: the compiler hands that record as one getter, which the button read as a plain record, so every such button said `Follow` and `Following` (a pack's "Follow all", an Oxy button's "Subscribe") and was named by them. Each field is now read through the getter.
- `.headingLevel(n)` on any view (a `Text`, a stack) is a heading for assistive technology and nothing drawn: `role="heading"` with its
  `aria-level` on the DOM, `.accessibilityHeading(.hN)` with the header trait on SwiftUI (`bloomHeadingLevel`). A top toolbar keeps it as
  its title's level, and a screen gives it to its top toolbar. It no longer warns "does nothing on this node".
- A modifier a node does not take warns once for each modifier and kind of node, never once a build: a view built again and again cannot
  flood the console.
- A modal on the DOM (the media viewer of `.fullScreenCover`, a sheet, a dialog) holds the page still by hiding the document root's
  overflow, and the body's only when the body has an overflow of its own. Hiding a body that is no scroller clipped the page to the
  body's box: under a body of `height: 100%` the document's scroll range shrank to the window, so a picture pressed in a feed took the
  page to its top and it stayed there once the viewer closed.
- `.onLayout` hands the view's frame over in the next animation frame, never inside the `ResizeObserver`'s callback: an app that writes from it (Ask Alia's caption sizing its sweep to the phrase, its rail's offset) changed what that observer or Alia's light's watches inside the callback, the browser's "ResizeObserver loop completed with undelivered notifications". Two layouts before a frame tell the last.
- A paging list (`.scrollTargetBehavior(.paging)`) scrolls with its host on the DOM, as every list in a screen does: the document on a page, a bounded host's pane (the compact pane, a Deck's part), a sheet's body. It no longer scrolls inside a box of its own, so a drag anywhere on the page and the page's scrollbar move it. While it is in the page its scroller snaps a page at a time (`[data-bl-paging]`: `scroll-snap-type: y mandatory`, each row `scroll-snap-stop: always`), and lets go when the screen leaves. Each page is the scroller's room under the chrome, as the old kit's `ScreenPager` measured it: the window (`100dvh`) or the host's box (`100cqb`), less the frame's gaps, the top toolbar unless it floats over the content, the bottom toolbar and the page's bottom bar (`--bl-bottom-bar`, which `BottomBar` publishes from a `ResizeObserver`).
- The page in front written to `.scrollPosition(id:)` is the one across the middle of that scroller, said by an `IntersectionObserver` rooted at it: no scroll listener and no layout read during a scroll.
- The page's panel (a `Card(…).pinned()` panel, the chat shell's page, every app's compact page) is the card's colour as the material paints it, from the paint engine and for each colour scope: what it shows (`--bl-panel-body`) is the card's tint over the page's colour through the material's filter (Mention's dark page rgb(23, 52, 78), was the bare card rgb(20, 55, 84)), and what it publishes to a banner or a docked toolbar (`--bl-panel-fill`) is that tint over the page's colour as it is (rgb(14, 44, 69)).
- A stack that goes away with no other to own the address says the pathname once what is built in its place is, not `/` at once: a region
  that read the pathname and built the stack again (an app's shell) disposed it, read `/`, then the new stack's path, and built itself
  again for ever on every address but the root (Mention's `/watch` and `/videos` froze the page).
- The DOM's stack gives no Back to its root or a tab's page, even pushed again over other screens (a sidebar's Home pressed from a post, or a reload whose saved history has entries under it): Back is where those lead, and the browser's own Back still goes to the screen before.
- `.scrollbar(.never)` on a DOM `ScrollArea` hid nothing: it compared with `hidden`, which is not in the spec's enum. Both are read now.
- A web `BottomSheet` with `.sizing(.fill)` and `.scrollable(false)` gives its height to its content: the body, its content and the sheet's view are one column the panel's height, so a view that fills the height takes what is left and a conversation's composer stays at the panel's foot (Ask Alia's composer was 1,941 px down a 784 px sheet; it now sits at its foot) while its thread scrolls in its own scroller.
- On the web a top toolbar inside a column spans the column whatever it aligns to, as Kotlin's toolbar fills its width: in Ask Alia's sheet the close sits at the sheet's end (the toolbar was 116 px of a 371 px column, the close next to "Alia"; now 371 px, the close at 327 px).
- A tab switch no longer flickers the whole screen on the DOM: `TabContent` shows the tab chosen with no fade or slide. The motion took the whole tab page, the profile's banner, summary and strip a screen draws in each tab included, and faded it in from nothing on every switch; now only the tab's own content changes and the rest stays as it was.
- On the DOM, a `Tabs` strip with more tabs than the room scrolls along itself (no scrollbar) instead of overflowing its card; the line under an `.underline` strip is inside its box, so the selected tab's mark is not clipped.
- A floating top toolbar with a title or with Back is 12 above and below a control-high row (68 under a finger, 60 under a fine pointer), at the root of its stack as when pushed, as the original floating toolbar is; one whose middle is a visual between its own groups stays 56.
- `.onToolbarRoom` watches what the room is measured against (the toolbar's row, what leads, the other actions) and never the action it reports for nor their group: the app grows the action to the room it is told, and the observer answered that growth in the frame it was written (the browser's "ResizeObserver loop" error on every "Ask Alia" caption change).
- `.onToolbarRoom` measures what leads up to the title's visual (`.titleVisual`) as well as its text: a launcher in the trailing group no longer grows over a centred mark.
- A top toolbar's title block keeps 4 on each side (the kit's `TITLE_PADDING`): after Back the title starts 12 from it, and an empty leading group takes no gap.
- A `Video` is positioned again on the DOM (`video.css`), so in a ZStack it paints in its order over a layer drawn before it that paints on its own (a blurred, scaled or faded poster): Mention's Clips showed its blurred backdrop over the reel on a wide window.
- A `.when(…) { v in … }` variant on the DOM records every modifier of the spec's list (`variants.modifiers`): the recorder's methods are made from that list, so `v.font("48")`, `v.leading`, `v.weight`, `v.border`, `v.allowsHitTesting`, `v.scale`, `v.rotation`, `v.offset` and a variant inside a variant (`v.when(on) { w in … }`) draw, and a modifier the spec adds is a type error in the runtime until it records it, never `v.font is not a function` and a blank page (Gemies' welcome headline). Breakpoint and state variants have rules for the new properties (`font-size`, `line-height`, `font-weight`, the texts' `--bl-text-*`, the borders, `pointer-events`, `scale`, `rotate`, `transform`).
- `.when(.dark) { v in v.foregroundStyle(…) }` (and every other variant) on an SVG mark (`SVGIcon`) is set on the mark itself, not on a box around it, so it outranks the mark's own `.foregroundStyle(…)`: a mark with a base colour takes its dark colour.

## 2.15.0

### Compatibility

- The call controls use the localized, immersive surfaces in Bloom 24.5. Install `@oxy.so/bloom` 24.5.0 or later with this version of the language.

### Added

- `colorHex(hex)` and `colorRGB(red, green, blue, opacity?)`: an app colour (`AppColorToken`) made
  where it is used, what a `.bloom` file's `Color(hex:)` and `Color(red:green:blue:opacity:)`
  compile to; the DOM runtime's are the CSS string. A hex that is none draws transparent.
- `.rotation(degrees)`: a turn computed as the view renders (a number of degrees), beside the
  rotation tokens and a `MotionValue`; a variant's too. It is what a `.bloom` file's
  `.rotationEffect(.degrees(angle))` compiles to.
- The DOM runtime draws `.rotation` (CSS's `rotate`, a token's degrees or a number) and
  `.anchor` (`transform-origin`), as React's transform does.
- `defineTokens({ length, corner })`: an app's own frame lengths (points, or a percentage of the
  parent such as `'48%'`) and corner radii, for values Bloom's scales lack (Mention's skeleton lines
  at 34–94%, a 5pt corner). `.frame(width: t.length['48%'])` and `.corner(t.corner['5'])` draw
  them; before, a `corner` token drew Bloom's default radius. A length that is not points or a
  percentage (a CSS variable) is refused, since Android and iOS have none.
- Call screens can draw the caller's portrait and the call backdrop through the `avatarSlot` and `backdrop` slots.
- `navigate(…, replace: true)`: goes in place of the screen in front. That is expo-router's
  `router.replace` on React (a press's navigator too) and `location.replace` on the DOM. The
  runtime's `navigate(href, params, { replace })` carries it as `Navigation.options`.
- `@oxy.so/bloom-language/router` exports `push(href)` and `replace(href)`, which Bloom's
  `push(href:)` and `replace(href:)` compile to: a path moves through the router the outermost
  `layout()` registers (Bloom's panel-aware `useRouter()`), an `http(s)` URL opens with
  `Linking.openURL`.
- `@oxy.so/bloom-language/router` exports `Redirect` (Bloom's panel-aware one: expo-router's
  `<Redirect href>`, a deck panel's own on the web), which `Redirect(to:)` compiles to.
- `@oxy.so/bloom-language/router` exports `useScreenFocus(effect)`: Bloom's panel-aware
  `useFocusEffect` that runs the latest `effect` each time the screen comes into focus and its
  cleanup each time it loses it, what `.onScreenFocus`/`.onScreenBlur` compile to.
- `@oxy.so/bloom-language/router` exports `Slot`, Bloom's panel-aware expo-router `<Slot />` (a
  deck panel's own on the web): what `Slot()` in Bloom draws.

### Changed

- A screen's header placement (`.headerPlacement()`), its Back (`.onBack()`, and
  `.navigationBarBackButtonHidden()`, which is `.onBack(null)`) and its reselect (`.onReselect()`) rise
  from a view it draws, as its title and toolbar already did. A route whose root is a host view
  around a shared screen (Mention's `ProfileWebScreen` drawing MentionProfile's `ProfileScreen`)
  gets the overlay header, the Back and the reselect the shared screen's root declares; before,
  they drew nothing there. The root's own still win.
  A Back or reselect closure that is new on each render of the view rises as one stable function
  that calls the newest, so it doesn't draw the screen's header again; an `AppLayout`'s own
  `.onReselect` stays its own.
- The spec names `.supportingLines`' tokens (`supportingLines`: `adaptive`) and, in its new
  `numbers` table, the parameters that take a whole number written out besides their tokens, so
  the compiler checks `.supportingLines(.adaptive)` and `.supportingLines(2)` alike.

### Performance

- A pressable whose only live variants are `.when(.pressed)` on its own box (native) is drawn by
  React Native's `Pressable` from its own pressed state (`style={({ pressed }) => …}`), as an app
  writes it: no state host, interaction context or conditioned leaf around it, so it costs no
  component, hook or context read over the same pressable without the variant. A press re-renders
  the Pressable alone. Variants under `hovered` or `focused`, or that reach the text or a layer
  inside the box, keep the state host. Rendering is unchanged.
- On the web, `Slider` and `RangeSlider` load `@oxy.so/bloom/slider` with the first slider drawn,
  not with the page, so an app's boot chunk no longer carries Bloom's slider (about 15 KB minified)
  for a settings page that may never open. Until the chunk is in, a slider draws its box at its
  size (its label, its track's room) so nothing moves when it arrives; once it is in, every slider
  draws at once. An app that draws Bloom's `Slider` itself shares the chunk by loading it with
  `import('@oxy.so/bloom/slider')`. A chunk that fails to load is not kept: the slider keeps its
  box and the next one drawn loads it again. Native is unchanged.

### Fixed

- An `ErrorBoundary` reads no context where its tree starts: a boundary around content that
  reads nothing (an `Embed` of a React row) no longer makes its root read the environment and the
  theme (Mention's feed rows, each in a `PostErrorBoundary`, paid two context reads a row). What
  it draws when it catches (`.fallback`) reads what it takes where it is drawn then, through
  `ControlDraw.later`, a control's way to draw a child it shows only later.
- `GroupedSectionItem` takes `.role(…)`: a row that opens a page can say it is a `.link`
  (it was B0501, as the node listed no role). Bloom's `GroupedSectionItem` already reads
  `accessibilityRole`, so a pressed row is a `button` only when it names no role.

## 2.14.0

### Added

- `.link(href)` on a stack (`VStack`, `HStack`): the stack is a link, drawn as it is (no ink).
  On the web it is an anchor (the address on hover, a new tab on a middle or modified click; an
  address outside the app opens in a new tab); natively a tap opens it outside the app. Its own
  `.onPress()` replaces the opening on a plain click or tap, the anchor's navigation prevented,
  as Expo Router's `<Link asChild>` does. `undefined` is no link, and `.link()` now takes it on
  every node that has one.
- `TrustBadge(score)` (`@oxy.so/bloom-language/media`): Bloom's `TrustBadge`, the reputation
  check-seal beside a person's name, at the account's score (0 to 100), with
  `.size(xs | sm | md | lg)`. `.onPress()` makes it a button and `.label()` replaces its "Trust
  level N of 100" name. It needs `@oxy.so/bloom` 23.13.0,
  the first release with `@oxy.so/bloom/trust-badge`.
- `handleView(body, equal?)`: a view with a handle, what the compiler emits for a view with
  `public func`s or a forwarded ref. Its body takes the ref a caller's `.ref(r)` passes as its
  second argument (`forwardRef`), memoised as `view()`'s. `Node.ref()` is generic over what the
  ref holds, and on such a view hands the ref to its component as React's `ref`.
- `@oxy.so/bloom-language/router` exports `usePathname` (Bloom's panel-aware one: expo-router's
  path, a deck panel's own on the web), which `@Environment(\.pathname)` compiles to.
- `useLatest(target, fields)`: writes a `@State` instance's closures again each time a render
  commits, for bloomc's refreshed `@State` callbacks (a `Mutation`'s `onSuccess:` reading a prop). (Its code already shipped in 2.13.0, whose notes left it out.)

### Fixed

- `navigate(…)()` called in a handler goes there now on React and the DOM, as it does on Kotlin.
  It used to throw a TypeError ("not a function") on the web.
  - `navigate(…)` returns a `Navigation` that is a function and still `instanceof Navigation`. A
    press modifier given one still goes through the navigator the view is drawn under.
  - Called, it goes through the router an app set with `setNavigator`, else expo-router's `router`
    (React). On the DOM, `$navigate` (#1323) goes through an app's `setNavigator` too (a React app
    hosting DOM views), else this tab's location.
  - The DOM runtime (`@oxy.so/bloom-language/dom`) exports `Navigation` and `setNavigator`.

## 2.13.0

### Compatibility

- The peer on `@oxy.so/bloom` is `>=24.1.0`, where it said `>=23.9.1`. Since 2.10.0 the shell's
  bottom bar calls Bloom 24.1.0's `useTabPagerActions().prepareDestination` and
  `AppDestination.prepare`, and reads its newer `BottomBarProps`. At run time it arms nothing
  on an older Bloom, but a typecheck that reads the language's source against Bloom 24.0.0
  reported three errors (TS2339 twice, TS2322).
- `.scrollPosition(id:)` on a `VirtualList` that does not page scrolls through Bloom 24.3.0's
  `VirtualListHandle.scrollToIndex`. The peer still allows `@oxy.so/bloom >=24.1.0`: on an older
  Bloom the written id no longer throws (`scrollToIndex is not a function`); the list skips the
  scroll, writes `none` back, and says once in development that it needs Bloom 24.3.0.

### Added

- The DOM renderer (`/dom`) reads `@Environment(\.safeAreaInsets)` and `@Environment(\.contentInsets)`:
  `safeAreaInsets()` and `contentInsets()`, getters of the std's `EdgeInsets`, the same object
  while the insets hold. The safe area is read as react-native-safe-area-context's web provider
  reads it (a hidden fixed element padded by `env(safe-area-inset-*)`, whole pixels, again on a
  resize), so both renderers agree. `contentInsets()` is the safe area outside a screen and,
  inside one, the larger of it and the chrome the screen provides (`screenInsets`, top and
  bottom).
- **`raisedFill`, a colour role for the level above the surface a view sits on**, as Bloom's Card
  fills itself there (`resolveSurfaceLayer`): the page's card on the page itself, else
  `surfaceFillOn` the surface's fill (the theme's text over it at 7% light, 10% dark). A link card
  in a post on a screen panel takes it (`.background(.raisedFill)`).
  - React: the leaf that paints it reads the surface (`OnSurface`), as `surfaceFill`'s does; no
    other leaf reads it.
  - DOM: `var(--bloom-surface-raised, var(--card))`. A container that publishes `--bloom-surface`
    publishes the level above it beside it; unpublished, it is the page's card. `surfaceFill` is now
    `var(--bloom-surface, var(--background))` there too (it was `currentColor`).
  - Kotlin: `Colors.raisedFill`, `surfaceFillOn` the backing an island's host hands it, else the
    page's card. `surfaceFillOn` is no longer internal.
  - A gradient refuses it, as it refuses `.surfaceFill` (B0502).
- `useLiveState(initial)`: React's `useState` with the state's live value beside it
  (`[value, set, live]`). The setter writes both, and an updater function is applied to the live
  value. It is what the compiler holds a `@State` in when an async function or a `Task` reads it.
- `routeParams(Route, kinds)` (`@oxy.so/bloom-language/router`): a route's props read from its
  URL through Bloom's panel-aware `useLocalSearchParams` (a deck panel's own params on the web),
  each by its kind (`string`, `string?`, `int?`, `number?`, `bool?`); a repeated query key is its
  first value, and props given to the route win. bloomc writes it for a route file's screen.
- `.scrollPosition(id: $top)` on a `VirtualList` that does not page scrolls on the web (React) as
  on Kotlin: the row whose id is written scrolls to the top (animated, below the list's header),
  then the list writes `none` back, so writing the same id again scrolls again. An id no row has
  yet waits for the rows; `.refreshable` keeps it. Mention's profile scrolls its tabs row this way.

### Performance

- `.pressScale()` alone is drawn by the core renderer (`motion/press-scale.tsx`), with no motion
  layer: it is no longer a modifier of the `motion` family, so a page whose only motion is a
  button's press (Mention's FeedHeader) loads none of `/motion`'s nodes, text rolls or gestures.
  With anything that plays beside it, it is `/motion`'s `PressMotionNode` as before.

### Fixed

- `toast(m)`, `toast.error(m)` and the other typed toasts hand Bloom only the arguments they were
  given: an absent options argument is no longer passed on as `undefined`, so an app's mock of
  `@oxy.so/bloom/toast` sees `toast.error(m)` called with `m` alone.
- `Skeleton("box").aspectRatio(r)` hands Bloom's `Skeleton.Box` its aspect ratio
  (`style={{ aspectRatio }}`), its height from its width, as a TSX skeleton wrote it (Mention's
  media grid and video skeletons). The modifier was dropped: a skeleton drew only its frame and
  corner.

## 2.12.0

### Added

- The DOM renderer (`/dom`) draws `.sticky()` on any view, held at its scroll container's edge (the
  top by default, or `.bottom`) as the React path's web `position: sticky` at 0, and `.zIndex()`, a
  level of Bloom's `Z_INDEX` scale by name (`.floating` is 10), a number or `auto`. (Its code already shipped in 2.11.0, whose notes left it out.)
- `EmptyView()` (SwiftUI's): a view that draws nothing and takes no room, so a stack gives it no
  spacing either. It is the body of a view that only runs effects: its `.task`, `.onChange`,
  `.onAppear` and `.onDisappear` run as any body's do. It takes `.id()` and no other modifier.

### Fixed

- An environment value that is an object (an app's actions, a model) is told apart by identity.
  Before, its modifier was keyed `env:name=[object Object]`, so every object of a key was
  interned as the first one ever set, and a provider's new value read as an old one.
  `EnvironmentValue` now admits objects, so `EnvironmentKey<T>`, `useEnvironment` and
  `.environment()` take a struct without a cast. The environments derived under an object are
  dropped with it, and its identity stays out of the style caches' key.
- `Embed(children).environment(key, value)`: an environment value set on an embed, or above it in
  the tree, reaches the plain React inside it (an `EnvContext` provider, as a `view()` body gets)
  and a language root placed in it. Text traits alone still add no provider.

## 2.11.0

### Added

- The DOM runtime draws a dialog's declarative chrome as Bloom's web `DialogContent` does:
  `.title` and `.message` over the content (they name and describe the panel), and `.buttons`, a
  row of Bloom's buttons, full width at `lg`, in each colour's recipe (`default` solid accent,
  `cancel` subtle neutral, `destructive` solid danger). An action closes the dialog and runs once
  it has closed, after `.onDismissed`; `shouldCloseOnPress: false` runs at once and keeps it open;
  `initialFocus`, `disabled`, `loading` and `testID` are drawn. Before, `.title` threw at runtime.
  Measured on the bench's new Confirm screen: `verify-confirm.mjs` 76/76 (texts, actions, paints,
  focus, names, behaviour, light and dark), `parity.mjs --open` 0 differences at one level per
  channel. (Its code already shipped in 2.10.1, whose notes left it out.)
- The DOM runtime's `$navigate` (`@oxy.so/bloom-language/dom`): `navigate(href, params)` on a
  page the DOM draws is a same-tab document navigation to the URL the React router would push
  (each `[segment]` from its params, a `(group)` left out, the params left over the query), its
  place read when it is pressed. Every other route of the app is still its React document, so
  the page goes there as a link does.
- `EdgeScrim(.bottom)` / `EdgeScrim(.top)`, Bloom's `EdgeScrim` as a node: its colour solid at one
  edge and fading to nothing at the other along Bloom's smoothstep ramp, across the width it is
  given and over the height its `.frame(height:)` sets, taking no presses. It fades from the fill
  of the surface it is drawn on (`useSurfaceFill()`), or from the colour `.color(…)` names (a
  role, or a role at an opacity). It is exported from `@oxy.so/bloom-language/page-footer` (and
  the root), beside `PageFooter`, whose scrim it is.
- The DOM renderer (`/dom`) draws `EdgeScrim` as Bloom's web does, an SVG gradient over its box
  with the same 17 stops, its colour the surface's (`--bloom-surface`, else `--background`) or
  `.color`'s.
- `AppLayout` says more of Bloom's `AppShell`: `.primaryAction(icon, label, action)` takes a handler in the destination's place (a page's own action, chosen by the page in front; on iOS no prominent tab), `.sidebar(Sidebar(...))` is the shell's sidebar (its variant, logo, search, `.secondary()` rows and the rest), `.activeDestination(name)` its selection, `.navFrom()`, `.contentMaxWidth()` (`'none'` no cap), `.reserveBottomBarSpace()` and `.panelAppearance('joined')` the shell's own. `.panels()` takes `false`, `null` and `undefined` for a panel that is not there.
- A `Panel`'s `.resizable([width, setWidth])` is a width the app holds (Bloom's `width` and `onWidthChange`), and `.resizeLabel()` names its divider.
- A `Sidebar`'s `.primaryAction(icon, label, onPress)`: its main command below the rows (Bloom `Sidebar`'s `primaryAction`).
- Tokens: the space `'520'` (a split list's widest, Allo's).
- `AppShellMenuButton()`: Bloom's drawer button for a page that draws its own header, named with `.label()`.
- `useContentEdgeInsets()`, what `@Environment(\.contentInsets)` reads on React Native: the safe
  area plus Bloom `Screen`'s chrome (its header, the bottom bar), as `EdgeInsets`. Outside a
  screen it is the safe area alone.
- `PageFooter().contentMargins(edge, space)`: the footer row's padding, Bloom `PageFooter`'s `contentContainerStyle` (Mention's video replies, `.contentMargins('left', 'sm').contentMargins('right', 'sm')`), one frozen style per set of margins as a scroll's.

### Changed

- The router's `PrimaryDestination` (the layout's primary action, which the iOS tabs read) holds `action`, a destination's name or a handler, in place of `destination`.

### Fixed

- The DOM runtime draws `.corner(.infinite)` as the React path does (`INFINITE_RADIUS`,
  `calc(infinity * 1px)`, Tailwind's `rounded-full`). Before, it wrote `border-radius: infinite`,
  which is no CSS, and a chip drew square (found by lang-dom-mention-1 on Mention's
  /settings/fediverse/transparency).
- The DOM runtime names a dialog's backdrop as Bloom's web Dialog does: "Dismiss <label>" from its
  `.label`, else "Dismiss dialog". Before, it fell back to the header's title, and to "Dismiss". (Its code already shipped in 2.10.1, whose notes left it out.)
- A `ScrollView` outside a `Screen` (a sheet's content) scrolls, as SwiftUI's does: it is React
  Native's own `ScrollView` there, given only what its modifiers set (`.contentView`,
  `.contentMargins`, `.spacing`, `.scrollIndicators`, `.keyboardTaps`, `.scrollDismissesKeyboard`,
  `.refreshable`, `.onEndReached`), so a sheet migrated from TSX draws the same tree. It threw "Screen content must be rendered inside <Screen>" from Bloom's
  `ScreenScrollView`. With a Bloom before `useScreenContext`, it stays the screen's scroller. (Its code already shipped in 2.10.1, whose notes left it out.)

## 2.10.1

### Performance

- A web bundle that tree-shakes keeps only the inputs a page draws. Each input constructor
  declares its own renderer (`defineControl`), and `Checkbox`, `RadioGroup`, `Segmented` and
  `Picker` are modules of their own, so a page with a `TextField` no longer carries Bloom's radio,
  segmented control, select or checkbox. `screen()` is likewise a module apart from `layout()`, so
  a screen route carries none of the navigators (`AppLayout`, `TabView`, `Stack`). The subpaths are
  unchanged.
- A web bundle that tree-shakes keeps only the lists and navigators a page makes. `VirtualList` is
  a module of its own, and each list constructor declares its renderer, so a page with a
  `VirtualList` carries no row, `List` or selection bar renderer, nor the Bloom components they
  draw. `AppLayout`, `Stack` and `TabView` declare their hosts, so a `layout()` that draws a view
  (a `VStack`) carries no `AppShell`, tab pager or bottom bar. The subpaths are unchanged.
- A web page boots with no grapheme break table. Every browser Bloom's apps support splits
  characters with `Intl.Segmenter`, so UAX #29's rules and their tables (about 21 KB minified,
  6 KB gzip) are a chunk of their own that only a browser without one loads. It starts loading as
  the strings load, and a character there is a code point until it is in. Native (Hermes) keeps
  the rules as before.

## 2.10.0

### Added

- The DOM runtime (`/dom`) draws a menu as Bloom's web `DropdownMenu` does: `Menu`, `Item` and
  `Section`, with `.icon`, `.iconSize`, `.iconForeground`, `.destructive`, `.disabled`, `.checked`,
  `.keepOpen`, `.tag`, `.selection`, `.title`, `.label`, `.testID` and `.presented`, a `Divider`
  as the menu's line, and the ARIA menu button's keys, dismissal and focus return. Its panel is a
  new shared anchored surface (`floating.ts`, Bloom's `FloatingPanel`), which the select's list now
  opens in too; only the innermost open panel takes Escape and Tab, and a panel opened again
  during its exit stays. Measured in Chrome against the React path on the bench's Menus screen:
  the panel, every row, title, line and glyph at 0px, the paints equal in light and dark
  (`verify-menu.mjs`, 110 checks).
- The DOM runtime's `$observe(make)`, what a view's `@Query`, `@SelectedQuery`, `@PagedQuery` and
  `QuerySpec` lower to on the DOM (the compiler's lowering is its own PR): `make(prev, onChange)`
  returns the standard library's observation (`QueryObservation`: `state()`, `dispose()`), made
  now and made again, with the current one as `prev`, when what it reads changes; one returned in
  `prev`'s place is kept (`reusing:`), a new one replaces it and the old one is disposed. Its
  `onChange` makes each reader read `state()` again; the view going away disposes it.
- `.avoidsKeyboard(behavior, offset?)` on a stack: a region kept above the keyboard (a chat's transcript and composer), drawn as React Native's own `KeyboardAvoidingView` with no view around it, on every platform, as the JSX it stands for. `behavior` is React Native's (`'padding'`, `'height'`, `'position'`: the token set `keyboardBehavior`), `offset` its `keyboardVerticalOffset`, a space token or a number computed at render (a header's measured height). Its padding, fill and accessibility props are the region's own; it reads nothing, so a root of host views around it has no boundary. A stack that takes presses keeps its press host and the runtime warns. The screen's `.keyboardAvoiding(fill?)` is unchanged.
- The shell's bottom bar runs a destination's `prepare` on press-in (Bloom's
  `AppDestination.prepare`), only when one of its pages prepares; with a Bloom that has no
  `prepareDestination` it arms nothing. (Its code already shipped in 2.9.0, whose notes left it out.)

### Performance

- The DOM runtime's own modifiers (`m$title`, `m$presented`, `m$readOnly`…) are `@__PURE__`, so a
  page bundles only the ones it calls: before, every page carried all of them.

### Fixed

- The DOM runtime's controls inside a dialog paint on its panel, as Bloom's web Dialog publishes
  it (`CenteredCard`: the page's fill at level 1), not on the page behind it; their material is
  live, as the panel's is. Before, a subtle button there drew rgb(255, 245, 248) where Bloom draws
  rgb(234, 222, 228) (light), and a solid one was 4 levels off. Measured with `parity.mjs --open`
  (new: a press before it looks) at one level per channel: the bench's new DialogControls screen
  0 differences open, light and dark (25 before); AddPanel's dialog 12 → 3, the 3 its select's field
  in dark, 2 to 3 levels off. A dialog page's stylesheet is 627 B gzip larger (its rungs, only on a
  page that draws a dialog); one without a dialog, 7 B. (Its code already shipped in 2.9.0, whose notes left it out.)
- A `Button` whose label is a string is drawn with it, as one whose label is a `Text` is:
  `Button(title).onPress { … }` with `title: String`, and `Button(String(localized: "…"))`,
  compile to the string itself as the button's child, which the label read only from `Text`
  nodes, so the button drew no label and had an empty accessible name.

## 2.9.0

### Added

- `@Observable` without React. `Observable` now lives in the DOM runtime's directory and
  imports nothing. `@oxy.so/bloom-language`, `/core` and `/dom` all export that one class
  (re-exported, never copied), so `instanceof` and a model shared by a React screen and a DOM
  screen keep working. `/dom` adds `$observed(() => model, fields)`: a getter that subscribes a
  DOM view to the fields it reads, subscribes again when the model changes, and unsubscribes with
  the view. (Its code already shipped in 2.8.0, whose notes left it out.)
- `@oxy.so/bloom-language/dom` exports `openURLAction`, `@Environment(\.openURL)` without React. It
  opens a link as the React path does on the web (react-native-web's `Linking.openURL`): resolved
  against the page, `tel:` in the window, any other link in a new tab (`noopener`). The completion
  runs after the call and is told `false` only for a link that is not a URL.
- `LinearGradient(colors:startPoint:endPoint:)` and `LinearGradient(stops:startPoint:endPoint:)`,
  in SwiftUI's signature: colour tokens evenly spaced, or `Gradient.Stop(color:location:)` (and
  `.init(color:location:)`) each at its own location, from one unit point of its box to another
  (`.top`, `.bottomTrailing`, …). It takes the space it is given, as SwiftUI's does, except for
  a side its `.frame` sets. React Native draws it with `experimental_backgroundImage` and the web
  with `background-image`, its colours from the theme. `.clear` is SwiftUI's name for the
  transparent colour. The TS constructor is `LinearGradient(gradient, startPoint, endPoint)`, with
  `GradientStop` and `GradientColors`. (Its code already shipped in 2.8.0, whose notes left it out.)
- `useSafeAreaEdgeInsets()` (from `/core`): the device's safe-area insets as `EdgeInsets`
  (`leading`/`trailing` for left/right), the runtime of the language's
  `@Environment(\.safeAreaInsets)`. (Its code already shipped in 2.8.0, whose notes left it out.)

### Performance

- A view that draws a settings row (`SettingsSection`, `SettingsSelect`, `SettingsValue`, a text
  or date field) no longer links Bloom's whole settings dialog. The rows come from
  `@oxy.so/bloom/settings-modal/rows` and `/fields`, not the `settings-modal` index. In Mention,
  the dialog (about 50 KB minified) had moved into web boot through one such view.

### Fixed

- The DOM renderer hands a stack's `.font` and `.leading` to the texts inside it, as the React
  path's environment does; a text's own still wins. `m$font` and `m$leading` set
  `--bl-text-size` and `--bl-text-leading`, which `.bl-text` reads. A text under a stack's
  `.font(.lg)` was 13px, against 17px on React. `bench/noreact`'s Texts screen has the three
  cases: 16 parity differences before, 0 after, light and dark.
- The DOM renderer's `Toggle` is a pressable that a column stretches, its 44px track at the
  start, as Bloom's React `Switch` is on the web: a toggle on its own in a column was 44px wide
  against React's 380, and a press along the row did nothing. In a row it is the track's width.
  `bench/noreact` has a `Toggles` screen: 0 parity differences, light and dark, where there were 8. (Its code already shipped in 2.8.0, whose notes left it out.)
- A test whose failed assertion prints a language tree reports that assertion: the palette a tree
  that reads no theme is drawn with (`NO_PALETTE`) is printed as itself, where Jest's diff read its
  throwing getters and reported "a tree that reads no theme painted from it (readsOf)" instead.

## 2.8.0

### Compatibility

- `react` is an optional peer, and `react-dom` (`>=19.0.0`) a new optional one, used by
  `/dom/react` only. The DOM runtime (`/dom`, `/dom/glyphs`) needs neither. The React path's
  entries still import React, and every app that uses them already has it.

### Added

- The DOM renderer has the environment (spec §7.4). A view builds what it holds before its
  chain's modifiers run, so bloomc builds what a chain holds under `$provide` when that chain
  sets a value: `.environment(key, v)`, `.controlSize`, `.buttonStyle`, or a `.disabled` that
  the view hands down (a stack's or a view's; a control keeps its own, as render.tsx
  `handsDownDisabled` does). The node itself does not take the value, as on the React path.
  - `@Environment(\.k)` is `$env(key)`, a getter: a value set from state reaches only what
    reads it, including a branch or a row drawn again later.
  - `EnvironmentKey(…)` in a DOM module is the DOM runtime's `defineEnvironment`. Keys match
    by name, so a key from either runtime is the same key.
  - A control inside takes a built-in value as if its chain named it first, so its own
    `.disabled`, `.size` or `.style` wins. The kinds that take each value are generated from
    `ENVIRONMENT_TAKERS` (`takers` in `tokens.generated.ts`).
  - What a chain holds is every view slot: a view, a list of views, an optional one (a getter,
    drawn under the values again when it changes), through parentheses. A view bound to a name
    in a body (`let label = Label()`) is built where it is placed, as React draws a node.
  - A control's own `.disabled`, `.size` or `.style` reaches it through a padding after a paint.
  - `\.locale` is still B0960.
- On the DOM, a disabled `Button` or `Toggle` draws Bloom's own disabled paint and no longer
  fades as a whole: the button's palette, and the switch's track and thumb at the one fade. A
  disabled stack, text or view only stops taking presses. On the React path, neither fades.
- The bench's new `Settings/Environment` screen has 0 parity differences against the React
  path, in light and dark.
- The DOM renderer draws a `SettingsSelect` as Bloom's web `Select` draws it, in place of the
  platform's `<select>`.
  - **The trigger** is a button (`aria-haspopup="listbox"`, `aria-expanded`), named by the select's
    label and holding the field. Its chevron turns over while the list is open, and its
    focus-visible ring is `SelectTrigger`'s.
  - **The list** (`listbox.ts`) is `SelectContent` in a `FloatingPanel`:
    - the floating material in the menu palette, 16px corners, 6px of padding, at least 266px or
      the trigger's width;
    - 4px under the trigger, flipped above and clamped 8px inside the viewport, scrolling past
      240px;
    - 28px `option` rows, the chosen one highlighted and checked;
    - modal, as Bloom's is: the press outside closes it and goes no further.
  - **The keys** are the ARIA listbox contract: a keyboard open focuses the chosen option;
    ArrowUp, ArrowDown, Home and End move; Enter and Space choose; Tab and Escape close it and give
    focus back to the trigger, after a press opened it too (Bloom's React `Select` lets that Tab
    move focus behind its open list). Escape closes a list inside a dialog, not the dialog.
  - **Stacking:** outside a dialog, the list takes a rank in Bloom's overlay registry, in Bloom's
    portal root in a React app.
  - **Weight:** its rules are a `needs:bl-listbox` part of `bloom.css`.
- `bench/noreact/verify-listbox.mjs` compares the open list against the React path in Chrome and
  checks its keys and dismissal on both builds. `run.sh` runs it for AddPanel and DeckSettings.
  The select's two parity differences are gone: AddPanel and DeckSettings have 0, with the
  admonition wash #1189 fixed.
- `$reactView(View)` (`/dom/react`): a DOM view as a React component, mounted through
  `BloomDomHost`, with the view itself as its `$dom`. `$dom(View)` (`/dom`) is that function for
  another DOM module's view, and an error naming a view built for React. The host adopts the
  runtime's stylesheet once through Bloom's `adoptStyleSheet` (a constructed sheet, which
  `style-src 'self'` does not block), following the app's mode (the root's `dark` class).
- `BloomDomHost` reads each prop when the view first reads it, so a prop React gives only later
  (an optional one), or stops giving, updates the view like any other.
- The DOM renderer's runtime (ADR 0004, the web without React) is published here, at three new
  subpaths:
  - `@oxy.so/bloom-language/dom`: the runtime `bloomc --renderer dom` output imports (signals,
    regions, keyed lists, BloomUI's nodes and modifiers, each its own export);
  - `@oxy.so/bloom-language/dom/glyphs`: Bloom's glyphs, one export each, apart so a page that
    draws one carries only it where the bundler does not tree-shake (Metro);
  - `@oxy.so/bloom-language/dom/react`: `BloomDomHost`, the TEMPORARY interop host that mounts a
    DOM view inside a React tree. It is the runtime's one module that imports React.

  They are another renderer's names, not the language's, so the codemod's table, the compiler's
  language modules and `entries.generated.json` do not list them. At the clean cut this package
  becomes `@oxy.so/bloom`, React-free on every platform.
- A paging list, in SwiftUI's spelling: `VirtualList(…).scrollTargetBehavior(.paging)` draws each
  row as a page the list's height, one per fling, through Bloom's `ScreenPager` (Mention's reels).
  `.scrollPosition(id: $current)` holds the id of the page in front both ways: the list writes it
  when a scroll settles on another page, and scrolls to the page whose id the app writes.
- `openURLAction(url)`: what `@Environment(\.openURL)` compiles to. It opens a link with React
  Native's `Linking` (a new tab on the web) and drops a link nothing can open, as SwiftUI does.
- `.borderColor(c)`: every edge's border colour, with no width, as a style writes one `borderColor` beside widths on some edges (Mention's reply elbow, `borderLeftWidth` and `borderBottomWidth`; a notification row's hairline below). Natively one `borderColor`, the tree React Native draws.
- Borders of edges that do not meet join one view (`.border(c, w, 'left').border(c, w, 'bottom')`), as paddings and corners do, so a corner between them joins too; a second border of an edge it already lines (or a reading-direction side beside a physical one) wraps the view, as before.

### Fixed

- A stack's `.disabled(state)` hands its current value to what is inside when the state changes.
  The environments under `.disabled(true)` and `.disabled(false)` were interned under one key (a
  `disabled` modifier's key is its kind alone), so the controls inside kept the first value they
  were drawn with. Found by the DOM renderer's environment bench (#1198), where the DOM path
  re-enabled the controls and the React path did not.
- The DOM runtime's admonition paints its tone's wash as Bloom's React path does
  (`SurfacePaint composite`): first composited onto the surface it sits on, at each surface depth,
  then tinted as an opaque fill. Before, the 24% wash sat straight over the material's filtered
  backdrop. In dark it read lighter and bluer: rgb(63, 57, 106) where Bloom paints
  rgb(45, 33, 76). DeckSettings' parity row for it is now 0 in both modes.
- The DOM renderer draws a plain `Text` as Bloom's `Text` with no variant draws it: 13px with the
  face's own line height, outside a row as inside one (it drew 15/20 outside a row). The bench's
  new `Settings/Texts` screen (a column, a wrapped line, nested runs, a row, its own size, leading
  and ink) goes from 94 parity differences to 0 against the React path.

## 2.7.0

### Added

- What plays and what a view presents are feature families, drawn only once loaded:
  - `@oxy.so/bloom-language/motion` (new) holds the motion values, transitions, keyframes and
    namespaces, and the motion layer the renderer draws a moving node and a text's roll with.
  - `/overlays` and `/confirmation-dialog` (existing) register what `.alert()`, `.dialog()`,
    `.popover()`, `.fullScreenCover()` and `.confirmationDialog()` draw.
  - `spec/language.json`'s `modifierFamilies` names each family's modifiers. bloomc imports the
    family into every module that chains one (`MODIFIER_FAMILIES`), and the root loads every
    family, so hand-written imports from the root draw what they always drew.
  - A view drawn without its family throws in every environment, production included, naming
    the import. A production build never drops an animation or a presentation in silence:
    `package.json#sideEffects` declares the registering modules, and `verify-bundle.mjs` fails
    when a tree-shaken bundle of a family's bare import loses its registration. Its negative
    control, `sideEffects: false`, fails it.
  - `/core` no longer carries any of them: unshaken, 1381 → 1240 KiB (467 → 416 KiB gzip).
- New entries, which slice the root without changing it:
  - `@oxy.so/bloom-language/core`: the language without its chrome (views, modifiers, values and
    renderer).
  - One entry per chrome family: `/command`, `/settings-modal`, `/sidebar`, `/rail`,
    `/page-footer` and `/layout` (`Toolbar`, `AutoHideBar`, `ResizeHandle`, `StickySection`).
  - `/text`: Bloom's strings, counted in characters, and the keys of its hashable collections.
    It loads no UI, and the standard library's string helpers become this entry, so an app
    carries one graphemes table.
  - The root re-exports every one of them (`export *`), so it names exactly what it did, and
    hand-written imports, the codemod and the reference keep importing from it. The compiler
    imports each name from its own entry (`module_of`). A compiled view therefore carries only
    the chrome it draws, on native too, where nothing is tree-shaken. Without tree shaking, the
    core is 1381 KiB against the root's 2090; the settings and the sidebar alone cost 663 and
    263 KiB.
  - `verify-bundle.mjs` fails in four cases: the core reaches a chrome module, a Bloom family
    only the chrome draws, or the strings; it exceeds its budget; or `/text` reaches anything but
    the strings.

### Changed

- On the web an icon's fill from a colour role is the role's CSS variable (`var(--primary)`), as a Bloom glyph paints its default, so `Icon(X).foreground('primary')` draws what a bare `<X />` draws; natively it is the theme's colour, as before.
- The className table maps NativeWind's safe-area classes (`pt-safe`, `pt-safe-offset-6`) to `.safeAreaPadding()`.
- The web parity harness compares an SVG paint attribute (`fill`, `stroke`) as the colour it draws, its variable resolved.

### Performance

- The chrome is no longer part of the core renderer. This covers the command palette, the
  settings, the sidebar, the rail, the page footer, and the layout family's toolbar, auto-hide
  bar, resize handle and sticky section. Each family's module (`chrome/<family>.ts`) makes its
  nodes and registers its host as a control, beside its constructors. A view that makes no
  chrome node loads neither these hosts nor the Bloom components they draw (`settings-modal`,
  `command`, `sidebar`, `rail`, `page-footer`) once the web build tree-shakes. The root exports
  the same names, and every node draws as before. A test walks the core renderer's imports on
  every platform and fails if one of these hosts or families is reachable from it.
- `spec.generated.ts` no longer writes `MODIFIERS` (each modifier's parameter types) or
  `CONSTRUCTORS` (each constructor's node kind). Nothing in the runtime, its tests or the tools
  read them. A web build dropped them already, but Android and iOS, which do not tree-shake,
  bundled their 37 KB with every `.bloom` view. The compiler keeps its own tables
  (`spec.generated.rs`).
- `ENUMS`, the table of every enum's values, is no longer a runtime value of `spec.generated.ts`.
  The runtime reads four of its 244 enums as values, and those are `RUNTIME_ENUMS`. The whole
  table moves to `spec-enums.generated.ts`, which the runtime imports only as a type
  (`import type { ENUMS }`, so a value read is a type error) and the tests and parity cases read
  whole. It was one object, which no bundler can prune: about 21 KB on native, 15 KB on web.
- The web stylesheet is generated compactly, as one template per property plus the values that
  fill it. `web-classes.ts` expands it once, on the first view styled on the web, into the same
  sheet and class table as before, character for character (`generate.mjs` checks this, and so
  does a digest test). The table drops from 274 KB to 31 KB (67 KB to 5 KB gzip).
- Android and iOS no longer bundle the web stylesheet at all (`web-classes.native.ts`): every
  reader of it is web-only.

## 2.6.0

### Added

- `useLocale()`: the locale a view is drawn in, `{ identifier }`, from the nearest Bloom locale
  provider (else the device's), what `@Environment(\.locale)` compiles to. (Its code already shipped in 2.5.0, whose notes left it out.)

### Fixed

- A string's character boundaries are segmented once for a run of offsets into it (the last
  string's are kept), so `regexMatches` over a long non-ASCII string is linear, not quadratic.

## 2.5.0

### Added

- `.navigationBarBackButtonHidden(_ hidden: Bool = true)` (SwiftUI's name) hides a screen's or a
  header's Back button, as `.onBack(null)` does in TS; `false` leaves it. It is how Bloom code says
  "no Back", since its `none` is TS's `undefined` (the navigator's Back).
- `lazyLoader(load)`, `asComponent(value)` and `isViewFactory(value)`: a React `lazy` loader whose
  module's `default` may be a Bloom view (made a component, once per view), which the language
  compiler wraps `lazy { … }`'s loader in. (Its code already shipped in 2.4.0, whose notes left it out.)

### Fixed

- `drawScreen(…, { throughViews })`: a route that switches between `view()`s (`Loading()` until
  its data arrives, then `Edit()`) mounts the new view with its own state, as a view's own
  component would, instead of handing it the old view's hooks.
- `drawScreen(…, { throughViews })`: a view's own `.environment()` (`Details().environment(Compact,
  true)`) is set where its body reads it, so the body builds its content and title with it.
- A pushed screen's explicit `.header(Header(…))`, and a root's `.onBack(undefined)`, offer the
  navigator's Back; a Header's own `.onBack()` still wins, and `.onBack(null)` still shows none.

## 2.4.0

### Added

- The opacity scale gains a `55` rung (0.55), for Mention's island, where the video mute button is 55% black. `.opacity(0.55)` gets a fix-it to `"55"`. The class-name table now maps the apps' two 55% uses.
- `.scrollLinked({ over, scale, x, y, opacity, anchor })` ties a view's transform and opacity to the nearest enclosing scroll's offset (Bloom's `useScrollOffset`). As the offset runs through `over`, each value goes linearly from the identity to the one given, clamped outside the range. A scale or opacity the chain also sets is multiplied, and an offset added.
  - It runs on the UI thread: Reanimated worklets derive each value, and Bloom's motion mapper writes them.
  - With no enclosing scroll, the view stays at the identity.
  - In `.bloom`: `.scrollLinked(over: 0...170, scale: 0.45, y: 16, anchor: .center)`.

### Fixed

- A `.glass()` or `.buttonStyle('glass')` button is sized by its input, matching Bloom's floating chrome: 44 (`lg`) under a finger (native, or the web with a coarse pointer) and 36 (`md`) under a fine pointer. It was always 44, even with a mouse. It follows a change of input device, through the runtime's `useTouchInput`, which mirrors Bloom's.

## 2.3.0

### Added

- `KeyedMap`, `KeyedSet` and `hashKey`: the `Map` and `Set` subclasses behind a compiled `.bloom` module's `[K: V]` and `Set<T>` of a struct, a payload enum or a `Double`. They find a key by Bloom's `==` (structurally; `-0` is `0`, and `NaN` equals nothing), in insertion order.
- **Screen chrome rises from any drawn view**, as SwiftUI's `navigationTitle` and `toolbar` preferences do: a view's `.title`, `.titleDisplay`, `.subtitle`, `.toolbar`, `.toolbarLeading`, `.backLabel` and `.scrollEdge` (on its call or its body's root, a `view()` or an inlined view) title the screen that draws it, at any depth, for what the screen's root does not say itself. The root's own wins, and an outer view's over an inner one's. Only views rise (a menu section's own `.title` stays its own), and a view that changes its title redraws only the screen's header (`rising-chrome.ts`, read by `ScreenHost` through `useSyncExternalStore`). Mention's lists/[id] and events/[id] set their title from the view they load.
- `Video(source, poster?)` (`/video-view`) takes a URL, a Bloom `VideoPlayer` or an app's expo-video player. It has `.poster()`, `.videoGravity('fill' | 'fit')`, `.controls('hidden' | 'automatic')`, `.muted()`, `.loops()` and `.autoplay()`. Autoplay goes through `useVideoPlayback`, the one audible video at a time.
- The entry also exports the video pool that `Bloom.Video`'s `VideoPlayer` plays through: `videoAttach`, `videoPlay`, `videoPause`, `videoSeek`, `videoRelease`, `setVideoDecoders` and `provideVideoPlayers`. One player decodes at a time by default, and a player that starts takes the decoder from the one before, which pauses and keeps its position.

### Performance

- A `view()` body that declares no screen chrome costs no hook and reads no context, as before: the rising chrome (`Post().title(…)`) is written through a wrapper only when the body declares some. The cost gate's `view()` body measured 2 contexts and 3 hooks where its memo component costs 1 and 0.

### Documented

- To move an app from 1.x, run `npx bloom-language-codemod imports . --write` (the codemod 0.8.0). It rewrites each TS import of a family's name from the root (`import { Row, TextField } from '@oxy.so/bloom-language'`) to the family's entry (`/containers`, `/inputs`), which 2.0.0 split out. Without the rewrite TypeScript reports `has no exported member 'Row'`, and at run time the name is `undefined`. The root keeps no re-export: one would load every family again.

### Fixed

- An `Image` of a ratio (`.aspectRatio(16 / 9)`) with no width or height of its own takes the width its column offers, as SwiftUI's does: in a `VStack(alignment: .leading)` (or `.center`, `.trailing`) it was drawn with no width, since an image has none until it loads. It stretches itself (`alignSelf: 'stretch'`, its pressable host's when it takes presses) unless it is placed (`.alignSelf`) or in an `HStack`.
- `toElement(Embed(<X a="b" />))` with no modifiers is now the element itself (its key kept), not a language root around it. A TS consumer that receives it as a `ReactNode` prop and reads `element.props` sees what TSX gave it. An embed with a modifier, or of a render function, keeps the root. Mention: LocalCheckoutPreview's `resultIllustration`.

## 2.2.0

### Added

- `inlineView(body)`: a view with no component of its own, what the language compiler emits for a stateless view whose body is one node. Calling it builds the body there, and the view is drawn in its caller's tree with no fiber, hook slot or context read of its own; modifiers chained on it apply around its body, as around a `view()`'s, and its `.id()` is its key. The body must call no hook.
- The spec gives each modifier a category (`modifierCategories` in `spec/language.json`), for a backend that draws modifiers itself, the native runtimes of ADR 0003: `layout`, `paint`, `text`, `interaction`, `accessibility`, `motion`, `presentation`, `screen`, `environment` and `identity` for the universal modifiers, each listed (the reference generator fails on one that is not), and `node` for every other, an option its node's own implementation reads. The modifiers reference shows each one's category.
- **A screen's chrome from the branch it draws:** a screen whose root is a `Group` drawing one branch (`Group { if loading { Skeleton().header(false) } else { Page().title("Job") } }`) takes the header the drawn branch declares (`.title`, `.header`, `.toolbar`, …), read synchronously as the root's is, as SwiftUI's `.navigationTitle` works from any branch; the `Group`'s own chrome comes first. A screen like jobs/[id] showed an empty default header.
- `@oxy.so/bloom-language/screen-host`: `drawScreen(root, { back })` and `ScreenHost`, what `screen()` draws its body with (a Bloom `Screen` with the root's `.title`, `.toolbar`, `.header`, `.footer` and `.sheet` as its chrome), for a navigator that is not expo-router's. Nothing it reaches imports expo-router. `back` is the Back a pushed screen's header offers when its root names none. `throughViews` draws a `view()` root through, so its body's chrome is the screen's. A test walks its imports on every platform.
- `characterCount`, `characters`, `characterSlice`, `characterBoundaries`, `characterOffset` and `utf16Offset`: strings in user-perceived characters, what compiled `.bloom` code counts by. They use `Intl.Segmenter` where the engine has it and UAX #29's rules (GB3 to GB13, Indic conjuncts' GB9c included, over generated break and Indic_Conjunct_Break tables, `scripts/generate-graphemes.mjs`) where it does not, as on Hermes; tested against `Intl.Segmenter` on emoji ZWJ sequences, skin tones, flags, combining marks, Indic conjuncts, Hangul and CR LF.
- The spec's typed object kinds: an object parameter may declare `fields` (each key's type, `?` when it may be left out) in place of `keys`, and a parameter `[name]` is a list of that object. The first is `dialogButton` (Bloom's `DialogAction`), with the token set `dialogActionColor` (`default`, `cancel`, `destructive`), which `Dialog().buttons(…)` takes as `[dialogButton]`. The reference documents both.

### Changed

- The className census and its generated table (`codemod/classnames.generated.json`) no longer
  count Schedio, a retired app: 27 apps, 1,909 utilities.
- `spec/language.json` lists `noneModifiers`, generated from `Node`'s methods: the modifiers whose value takes `undefined`. The language compiler lets a `.bloom` token argument be `none` there. (Its code already shipped in 2.1.0, whose notes left it out.)

### Fixed

- **A React element where a view goes is drawn, not dropped:** a TS caller that hands a Bloom view's `View`/`View?`/`[View]` prop a React element (`slot={<Text>Scheduled</Text>}`, Mention's composer handing PostHeader its schedule label) got nothing drawn, silently, as the runtime skipped any child that was not a node. Such an element is drawn in place, as an `Embed` of it (mention14 element-to-view-prop).
- A screen whose root `Group` draws one branch takes that branch's chrome, as SwiftUI reads it from any branch: its `.sheet`s, and its `.footer`, `.floatingAction` and `.testID` where the root has none of its own (the title and toolbar already were). They were dropped (Mention's feeds FAB, PostDetailScreen's reply footer and `post-screen` test id). The branch's test id names the screen and is taken off the branch inside it, so it is found once.

## 2.1.0

### Added

- `Observable` and `useObserved(model, fields)`: the store under a Bloom `@Observable` model (ADR 0002). Its fields are plain properties written through `$set`, which redraws only the views that read that field; bloomc subscribes each view to the fields it reads.
- `.id(value)` on the 48 nodes that chain no universal modifiers (`GroupedSectionItem`, `Action`, …), as 0.x's `key=`.

### Fixed

- A root that is the child of an `asChild` element (`<Link href={h} asChild>{toElement(…)}</Link>`, Mention's post time) dropped the props the element merged into it (the `href`, the press, the role), so it was no link. The root hands them to its outermost host, merged as a Slot merges them: both handlers run (the view's first), the styles stack, and a prop the view sets is its own.

## 2.0.0

### Compatibility

- The published compiler 1.6.0 reads a language view only from the root, and writes a `.bloom` module's imports there. With 2.0.0, a family's nodes imported from their entry are drawn at run time, not compiled, and a `.bloom` module does not build. The next compiler release reads and writes each family's entry; until then, an app with `.bloom` modules stays on 1.x (no app has one yet).

### Breaking

- Each family of nodes is an entry of its own, `@oxy.so/bloom-language/<family>` (`/inputs`, `/list`, `/containers`, `/overlays`, `/settings`, `/chart-cards`…, one per file of `src/controls`), and the root exports only the language: its layout, text, media and navigation views, modifiers and values. A family's module declares its renderers where it defines its nodes (`defineControls`), so an app's bundle carries the families it imports and no other: Allo's first web chunk went from 3.50 MB to 2.60 MB gzip. The reference names each node's module, `package.json#exports` is written by `scripts/generate-entries.mjs` (with `spec/entries.generated.json`, the table the codemod and the compiler read), and the codemod writes the new imports. To move an app, import each family's names from its entry; TypeScript names any that moved. A major: an app on `^1` keeps 1.7.0 until it moves its imports (`create-oxy-app`'s language template imports `TextField`, `Toggle`, `Picker`, `Field`, `ListItem` and `GlassGroup` from the root).

### Added

- `.ownScreen()`: a `screen()` branch that is a surface of its own (Bloom's `CallScreen`, `IncomingCallScreen`, a story viewer) is drawn as it is, with no Bloom `Screen` around it, its sheets, colour scope, keyboard avoidance and providers still drawn; another branch of the same body stays a Screen. A branch that returns `null` draws nothing (it drew an empty Screen).
- `.provider(Component, props)`: a screen's provider takes the props it needs besides its children (Allo's ask provider with its context), and `.provider(undefined)` draws none, for a provider only some people get.
- `.role(undefined)`: a role chosen at render that may be none (`.role(href ? 'link' : undefined)`). A pressable with `.pressScale()`, a button by default, then names itself nothing, as Bloom's `PressableScale` handed `accessibilityRole={undefined}` does (Mention's suggested profile tile).
- `view(body, equal)`: an optional second argument, `memo`'s comparator (what a `.bloom` view's `equal(old, new)` member compiles to).
- The spec's `signatures`: each node constructor's positional parameters, read from its declaration (`scripts/generate-signatures.mjs`), which bloomc checks a node's arguments against.

### Changed

- The spec's table of the modifiers each node takes is a type (`NodeModifiers`), read only by the type checks, so no bundle carries it (about 500 KB of the web chunk).
- `verify:bundle` (CI): the root bundled as an app's web export bundles it reaches no family beyond the ones the renderer draws itself, and stays within its budget.

## 1.7.0

### Compatibility

- Requires `@oxy.so/bloom` 23.9.1 or newer (its `BloomImage` names an image by its `alt` on the web, which `Image(source, alt)` draws through); the peer is `>=23.9.1`.

### Added

- `.offset({ x, y })` takes points the view computes as it renders (`.offset({ y: nudge })`, React Native's `translateY` by a size's own amount), the geometry rule a frame, a pinned edge, a stacking order and a padding follow (spec `points.params`); a number written out stays a token. `.aspectRatio()` was a number already: a ratio computed at render (a media's own) is documented beside the written one.
- Tokens: the frame length `'auto'` (a width's or a height's own size, React Native's and the web's `auto`, Tailwind's `w-auto`/`h-auto`), which takes back a Bloom component's own length for its content's (a `Field`'s full width); the stacking level `'1000'` (`z-[1000]`).
- `.border(undefined, width, edge?)`: a border width in the platform's default colour (React Native's black natively, react-native-web's own on the web), as a style with a `borderWidth` and no `borderColor` draws it; a colour chosen at render may be none (`.border(subscribed ? 'border' : undefined, 'thin')`). It paints nothing from the theme, so a root or `view()` body around it reads none.

### Changed

- A root whose tree is host views alone (stacks and spacers, the spec's new `reads.hostViews`) and reads nothing is those views, with no boundary fiber: a root over a bare `View` costs what the `View` does (Mention's splash marker, an empty sticker frame). A tree that comes to read something is drawn again under a boundary; one that holds a `view()`, an embedded element, a control or a list keeps its boundary whatever it reads.
- A RawText reads nothing set above it (it takes no inherited trait), and the theme only when a role inks it: a lone RawText, or one in a `view()` body, costs React Native's `Text` in a component that inks it.
- An Avatar's and an AvatarGroup's own props (size, shape, avatar colour, motion, presence, the group's layout and counts) read nothing where a tree starts, so a `view()` that hands its props to Bloom's Avatar costs what the component that renders it does (Mention's `AccountAvatar`: two context reads fewer).
- The modifiers that read nothing where a tree starts are the spec's `reads.nothing`, one list for the runtime and the compiler.
- `InlineMarkdown`'s `.plainRun()`, `.linkView()` and `.suffix()` hand back runs of the text (`TextRuns`: one run, or several in order, strings beside spans and element runs), drawn as runs of the line, so a post's linkified plain run is its prose as strings and its mentions, tags and URLs as spans, with no span around the prose. A string they returned was dropped before.

### Documented

- A Card's fill is Bloom Card's `style.backgroundColor` when it is in the card's own box (after its padding and frame, before a corner), so `.background('transparent')` there draws no surface: the parity suite holds Mention's three composer cards (an article preview, an event in a row, a room) to Bloom's Card with their caller's zeroed chrome, and the cost gate holds such a card to Bloom's Card with that style.
- Pressable runs and element runs inside a text: a span takes `.onPress()` and `.onLongPress()` as a nested React Native `Text` takes `onPress`, and `Embed((render) => <Link href asChild>{render(Text(…))}</Link>)` hands expo-router's `Link asChild` a span's host (its href, role and press, an anchor on the web, and the Link's own `hrefAttrs` such as `rel: 'nofollow'`). Parity and the per-node cost gate measure each against the JSX it stands for.

### Fixed

- A tab's selection reaches the web: a view with `.role('tab')` and `.accessibilityState({ selected })` writes the flat `aria-selected`, as an option already did, the two roles ARIA gives one. react-native-web reads no `accessibilityState`, so a tab lost its selected state there. Parity: a tab selected and not, against React Native's View with `accessibilityRole="tab"` and its `aria-selected` on the web.
- `Image(source, alt)` names the image on the web (its `aria-label` and `<img alt>`), as `.label()` does and React Native's Image with an `accessibilityLabel` does, with the next Bloom's `BloomImage` (which hands `alt` on to react-native-web as its `accessibilityLabel`). Parity: `parity/image-name.cases.tsx`, against React Native's Image on the web and Bloom's image natively.
- The web parity harness drops what a browser drops: a `pointer-events` of `box-none` or `box-only` (react-native-web writes React Native's values as they are for a `pointerEvents` in an inline style), which jsdom kept. Layout parity holds `.when('native', (v) => v.allowsHitTesting('children'))` (and `'self'`) equal to such an inline style, and `.allowsHitTesting('children')` to a StyleSheet's, which react-native-web compiles into its prop's classes.

## 1.6.0

### Compatibility

- Requires `@oxy.so/bloom` 23.9.0 or newer (its `readThemePaint()`); the peer is `>=23.9.0`.

### Added

- React Native props as modifiers, each written on the view's outermost host as the JSX writes it: `.accessibilityElement(on)` (`accessible`), `.focusable(on)` (`tabIndex` 0 / -1), `.collapsable(on)`, `.onLongPress(action, duration)` (`delayLongPress`, with the duration `'500'`), `.sticky(edge?)` (the web's `position: sticky` at 0; native draws in place) and `.position({ horizontal, vertical })` (`insetInline` / `insetBlock`). `Text(...).textShadow(shadow)` takes the tokens `'0 1px 3px rgb(0 0 0 / 0.8)'` and `'0 1px 2px rgb(0 0 0 / 0.8)'`. `TextField(...).textContentType(type)` is iOS's content type.
- Bloom component props as modifiers. Dialog: `.control(control)` (Bloom's `useDialogControl()`; it ends the chain as `.presented()` does), `.detached()` and `.panelFrame(frame)` (Bloom's `panelStyle`); the space token `'540'`. AvatarGroup: `.ringColor(color)`, `.variant(rendition)` and `.itemAction((item, index) => view)` (Bloom's `renderItemAction`). Avatar: `.cornerRadius(radius)`. Avatar and AvatarGroup: `.motion('auto' | 'always' | 'never')`. Search: `.editable(false)`. ScrollView: `.stickyIndices(indices)`.
- A list's end action, refresh action and sticky rows chosen at render take `undefined` for none: `VirtualList(...).onEndReached(action | undefined, threshold?)`, `.stickyIndices(indices | undefined)`, `ScrollView(...).onEndReached(action | undefined)` and a `RefreshAction`'s `onRefresh`. `Row(...).onPress(undefined)` is an `Item` with no press, as Bloom draws `onPress={undefined}`.
- App colours (`defineTokens({ color })`): `SpinnerIcon().tint()`, `Loading().tint()`, `Header().scrimColor()` and a control's painted colour props take one, passed to Bloom as written. An app colour token gives itself at an opacity, as a role does (`severity.color[level].opacity('12.5')` is the hex with its alpha byte; an `rgb()` becomes an `rgba()`).
- Tokens: the opacities `'5'`, `'25'`, `'12.5'` and `'31.4'` (the last two are the hex alphas `20` and `50`); `.font('system-mono')`, the platform's monospaced face; a pinned edge at `'100%'`; a shrink rank of `'20'`; `.cursor()`, the web's pointer (`auto`, `default`, `pointer`, `grab`, `grabbing`, `text`, `move`, `not-allowed`; native has none).
- Padding takes points computed at render, the same rule as geometry (`.padding('leading', depth * 12)`); a number written out is still a token. A popover's `.alignOffset()` takes points the same way.
- `.safeAreaPadding(edge, 'content')` pads by Bloom's `useContentSafeAreaInsets()`, what the frame around the view left of the device's insets; a padding beyond it joins it on the view.
- The roles `option` and `listbox`, written as the web's `role`. A `Row`'s `.role('option')` is Bloom Item's `role="option"`, and its `.selected()` becomes `aria-selected`.
- Text inputs (Search, TextField, TextEditor): `.inputMode()`, `.inputRef(ref)` (the `TextInput`'s own ref, which a `.focused()` binding also reads; `.ref()` stays the box's) and `.onSelectionChange(fn)`.
- A variant under a settled condition (a platform, `disabled`, a boolean) takes what the chain itself takes, except a box layer, a placement, a press, a name or motion: the spec's `variants.held.except`, read by the runtime and the compiler. `when('native', (v) => v.accessibilityHidden())` hides a view from native screen readers only.
- `Button(Group(Icon(X)))` whose glyph names no ink of its own draws the glyph in the ink Bloom hands it (Bloom's `(color) => <X fill={color} />`), with no glyph box. A circle or pill whose content is one view is Bloom's icon button (`iconOnly`), so `Button(Group(busy ? Loading() : Icon(X)))` keeps its square.
- A glyph that is only placed (a margin, a flex, a pin) takes its placement as its own style, with no view around it. `currentColor` is the glyph's `color` on every platform.

### Performance

- A root (`toElement`, the compiler's root) and a `view()` body read only what their tree takes from where it is placed: the environment when a node takes a value from above (a press, a text, a glyph with no colour of its own), the theme when a node paints a theme colour. Both read through React's `use`, so a root whose tree comes to read more keeps its state. A tree of fixed geometry reads no context and needs no theme provider.

### Fixed

- A text trait under a condition that holds as the view renders (a platform, a disabled view) is the chain's own: `RawText(x).when('native', (v) => v.font('system-mono'))` wrote no font family on native, because the trait went into the live variants, which React Native's Text and a span do not read.

## 1.5.1

### Fixed

- A disabled solid `Button` or `FAB` on glass (`.glass().disabled(true)`) keeps its glass neutral. Its tone tinted the glass whatever its state, so a disabled submit read as live (Mention's composer: a blue Publicar with nothing to post); Bloom's own lens control draws its disabled paint, which is neutral, and now the two agree.

## 1.5.0

### Compatibility

- Requires `@oxy.so/bloom` 23.8.0 or newer (its `pressHighlight`, `useTabPagerActions()` and `Screen`'s `replacesBottomBar`); the peer is `>=23.8.0`.

### Breaking

- Removed the nodes, modifiers and tokens of the CRM, music and media, and creator families Bloom 23.8.0 removes (no app imports them; see Bloom's changelog for each list): among them `ContactProfileCard`, `PipelineBoard`, `NoteCard`, `RecentHiresCard`, the player, library, lyrics, queue and track-list nodes, the creator studio's nodes and `ShareSheet`, with `.stage()`, `.liked()`, `.shuffle()`, `.volume()`, `.release()`, `.pitch()` and the other modifiers only they took.

### Added

- `.replacesBottomBar(value?)` on a screen's root: Bloom `Screen`'s `replacesBottomBar` (Bloom 23.8.0). The screen's own bar replaces the app's bottom bar, which steps aside on the UI thread from the screen's first frame without re-rendering the shell.

### Changed

- A hover group's press highlight (`.hoverGroup()` on a view that takes a press) costs the view nothing: it is Bloom's `pressHighlight`, drawn on the `Pressable` the view already is, in its tree's palette, with no component, hook, state or effect of its own. Android: the platform ripple (`android_ripple`), one object per palette. iOS: the `Pressable`'s own pressed state lights the wash under the children, and a press re-renders that `Pressable` alone. 1.3.0 drew it with a component of its own, a shared value and `SubtleHover`'s animated wash: Mention's feed row paid 9 hook slots and one component per row. The cost gate holds a pressable hover group equal to a bare press (fibers, hooks and context reads; Android in the parity suite, iOS in the unit suite). On iOS the wash clears at once on release (1.3.0 faded it over 150 ms).
- `AppLayout` reads the tab pager's actions alone (`useTabPagerActions()`), so a navigation, a pushed route included, no longer re-renders the whole shell; only the bottom bar draws the page in front. The iOS `TabView` reads its pages the same way.

## 1.4.0

### Added

- `VirtualList(...).itemLayout(fn)`: Bloom's `overrideItemLayout`. `fn(layout, item, index, columns)` sets `layout.span`, so a full-width row (a header, a tab strip) spans a grid of `.columns()`. FlashList and the web honour it; the `FlatList` fallback gives every item one column, as Bloom's does.
- `VirtualList(...).headerFitsContent()`: the header's container is its content's height and the list's width (`ListHeaderComponentStyle`'s `flexGrow: 0, flexShrink: 0, alignSelf: 'stretch'`, one frozen object for every list), so the engine never stretches it to the viewport and a sticky row after it starts under it.
- With both, a grid list such as Mention's profile media grid is written as `VirtualList(rows, row)`. The cost gate holds a grid with these props equal to its JSX in components, hooks and context reads, per row and for the whole list.

## 1.3.0

### Compatibility

- Requires `@oxy.so/bloom` 23.6.0 or newer (its `usePressHighlight`).

### Changed

- On Android and iOS a view with `.hoverGroup()` that takes a press shows Bloom's press highlight (`usePressHighlight`): Android's ripple on its `Pressable`, iOS's wash under its children. A view whose press handler is absent, or whose press fades (`.pressFade()`), takes none. The web is unchanged.

## 1.2.0

### Breaking

- Removed the logistics nodes no app wrote, with Bloom's families: `CarrierQuoteCard`, `CarrierQuoteList`, `EarningsSummary`, `EarningsBreakdown`, `EarningsPayoutRow`, `JobCard`, `JobBoard`, `SignaturePad`, `ProofOfDelivery`, `VehiclePicker`, `ShipmentLoadPicker`, `ShipmentOptionsList`, `ShipmentRequestForm`, `DeliverySlotDays`, `DeliverySlotOption` and `DeliverySlotPicker`, and the modifiers only they took (`.strokeWidth()`, `.day()`, `.filtersOpen()`, `.selectedExtras()`, `.access()`, `.window()`).

### Changed

- A tree reads the theme once, where it starts: a `toElement` root (beside the environment), a `view()` body, and the content of a Bloom component that re-themes what it holds, which is a tree of its own (a dialog's content, a full-screen player's slot). Every node of it paints from that read where it is drawn. A painted node is its host with the palette's colours: it has no `Painted` leaf of its own and reads no context. A node with live variants (`Conditioned`) and one that paints the surface fill (`OnSurface`) keep their leaf, and also paint from the tree's palette.
- A drawn node records the palette it was drawn with, so a theme switch draws each tree again once. That includes a node that kept its identity and a list's rows. A `view()` body now runs again on a theme switch, as a JSX component that reads the theme does.
- A list row (`VirtualList(items, row)`) or an `Embed` render function that returns a language root (`toElement(chain)`) draws it as part of the tree, with no boundary component and no context read per row. Write a list of language rows this way, not as Bloom's JSX `VirtualList` whose `renderItem` returns `toElement(...)`.
- A root reads two contexts, the environment and the theme, where it read one before. A node that paints now adds no read, so a root with any painted node costs no more than before. A root that paints nothing costs one context read more.
- The cost gate (`parity/cost.parity.test.tsx`) measures each node against a JSX component that reads the theme once and paints by hand, and asserts that they are equal in components, hooks and context reads. It covers several painted views in one tree, a painted nested root, and a painted list row per row. A theme-switch gate (`parity/theme-switch.parity.test.tsx`) checks that a tree switched to dark draws what the same tree mounted dark draws, and that a `view()` body runs once per switch.
- A `FAB` is a squircle unless its chain names a `.shape()` (was a circle), as Bloom `Fab`'s default is, on every platform: its glass takes the 28% corner at its diameter. `.shape('circle')` keeps the capsule.
- The shell's bottom-bar FAB (`AppLayout(...).primaryAction(...)` on Android, OxyOS and the web) is Bloom's own `Fab` on no glass of the language's, the component and the paint the sidebar draws for the same action, so the two are always one colour (the accent): a tinted lens on Android, the surface tint over the frost on the web.
- An untinted glass under a solid control (a `FAB`, a `glassProminent` button) is tinted glass: on the lens the fill at 0.8 (was 0.96), Bloom's lens controls' strength, so the glass still shows through it; on iOS the system's tinted Liquid Glass, and before iOS 26 the fill at 0.8 over the blur (was opaque).

### Fixed

- A FAB's shaped glass host is cached by the host itself in a `Map`, so a host that is a string (a test's stand-in) no longer throws.

## 1.1.1

### Changed

- A language root placed straight into a language tree (`Embed(toElement(chain))`, or the root the compiler lowers `toElement` to) is drawn as part of that tree, in the environment provided at that point: it adds no component and no context read. A grid row that embeds a cell built with `toElement` paid two boundaries per cell.
- On Android and iOS a fixed colour role (`white`, `black`, `transparent`, at an opacity too: `black/half`) is drawn as its value, as Bloom's theme defines it in every scheme: no `Painted` leaf and no theme read for a style or a glyph that paints with one. The web keeps its CSS variables.
- The cost gate (`parity/cost.parity.test.tsx`) also asserts a node mounts no more components than its JSX, and covers nested roots, a fixed role at an opacity, a white glyph and a box of computed geometry.

## 1.1.0

### Compatibility

- Requires `@oxy.so/bloom` 23.1.0 or newer (its floating control size and the FAB's shape geometry).

### Breaking

- An `Action`'s hit slop is the universal `.hitSlop(edge?, token)` alone: `ActionOptions` no longer takes `hitSlop` (raw insets or a number).

### Added

- Presses and accessibility: `.pressFade(opacity?)` (React Native's `TouchableOpacity` as the press host), `.accessibilityState()`, `.accessibilityValue({ min, max, now, text })`, `.liveRegion()` and `.accessibilityHidden()`.
- Layout: auto margins, `.horizontalSpacing()` and `.verticalSpacing()`, dashed and dotted borders (`.borderStyle()`), the off-scale sizes, borders, fades, corners (7, 15, 999 as `full`) and stacking levels apps write as numeric tokens, the 38 and 76 space tokens and the 96px line, an aspect ratio on any view, `.safeAreaPadding(edge?)`, a hit slop per side, `.clipped(false)`, `.contentGrows()` on a scroll and a `VirtualList`, a `VirtualList`'s `.contentMargins()` and `.spacing()`, percentages of the parent for a pinned edge, and the display face beside a numeric size (`.font('display')`).
- Geometry computed at render: a frame's lengths, a pinned view's edges and a stacking order take points besides their tokens (`spec.points`); a number written out stays a token, and the compiler refuses a literal.
- Screens: `.colorScope()`, `.keyboardAvoiding(flex?)`, `.provider()`, `.screenBackground()` and `.reselectTop()` on a screen's root.
- Menus: Bloom's dropdown everywhere (`.menuStyle('dropdown')`), sections of choices drawn as radio rows (`Section(...).selection()`), a menu the app opens (`.presented()`), and a row's and a submenu's own glyph size and ink.
- `surfaceFill`, a colour role: the fill of the surface a view sits on (Bloom's `useSurfaceFill()`), read only by the leaf that paints it.
- Views as content: a header's title and subtitle, a button's content and the views beside its label; a button's inks and spinner; a field's lines; a tab's own box and label font; a Chip's colour chosen at render; the Button, Card, Chip and Field props apps write.
- A pull to refresh as `{ refreshing, onRefresh }` (a query's `isRefetching` and `refetch`), with a tint per platform; `.ref()` and `.onLayout()` on the outermost box; `Dialog`'s `.onDismissed()`; hit testing chosen at render and a `Divider`'s own axis; a `Search`'s most characters.

### Glass

- A `Button` on glass (`.glass()`, `.style('glass' | 'glassProminent')`) is Bloom's floating size (44pt), whatever size its chain or environment names.
- `FAB(...).shape('circle' | 'rounded' | 'squircle')`: its glass takes the silhouette's corner at the FAB's diameter. A FAB is tinted with the accent by default, and on the lens a solid control's fill tints its glass at 0.96.
- On Android and OxyOS a `Menu`'s trigger is glass only when it says `.glass()` (or sits in a glass): a bare trigger (a feed row's ⋯) draws no lens, and its menu still grows out of its shape. An open lens menu frosts more than its trigger (`lensMenuBlur`).
- The web frosts a glass's backdrop as the material does.

### Changed

- `RawText` is React Native's own `Text`, writing only what its chain names: a text that names no family draws the platform face (Roboto on Android, San Francisco on iOS, the system stack on the web), not Bloom's base face.

### Performance

- `toElement(chain)` and a view body's returned chain compile to a function that builds them, so the React Compiler keeps a component that draws the language; a bare view's `toElement` stays a call, with no boundary fiber.
- A press-only `.pressScale()` holds `PressableScale`'s hooks alone; a painted leaf reads the theme once on native; a boundary reads one context (the environment carries the animation scope); a state-varied leaf subscribes to the window only for a breakpoint variant. A node costs React no more hooks or context reads than its JSX, held by a cost gate in the parity suite.

## 1.0.0

First release. Bloom's UI language: views as functions, modifiers chained in order (order means nesting), every value a Bloom token. It draws Bloom's own React Native and web components, with parity against hand-written Bloom on native and web, light and dark. See `docs/bloom-language.mdx` in the Bloom repository.

### Compatibility

- Requires `@oxy.so/bloom` 23.0.0 or newer, React 19, React Native 0.81 or newer and Reanimated 4.6 or newer. `expo-router` (for `@oxy.so/bloom-language/router`), `expo-glass-effect`, `@expo/ui` and `expo-blur` are optional peers for the platform components.
- iOS is type-checked and covered by the Jest parity suites but not yet verified on a device.

### Added

- The core: the node model, `view()`, the environment and custom modifiers, over one spec (runtime tables, the web stylesheet and the compiler's tables, generated from `spec/language.json`).
- Layout, text, icons, material and glass, buttons, avatars, inputs, platform components, navigation (`@oxy.so/bloom-language/router`), overlays and feedback, app chrome, images, containers, and Bloom's generic and product components as language nodes.
- Variants, the motion engine's modifiers and gestures, and interop with plain React Native and Bloom JSX.
- The spec (`spec/language.json`) and the className table (`codemod/classnames.generated.json`) ship with the package, for `@oxy.so/bloom-language-codemod` to read the language the app installs.
- Pair it with `@oxy.so/bloom-language-compiler` for build-time hoisting and chain checks, and with `@oxy.so/bloom-data` for data and state.
