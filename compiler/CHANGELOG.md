# Changelog

## 2.13.0

### Added

- Android draws `.truncation(…)` on `Text`: `head`, `middle` and `tail` ellipses, or `clip`, which keeps one line unbroken and cuts it where its box ends. It no longer stops the Android build.
- `PeerMedia` and `GroupMedia` support direct and group calls on Android and the web. `PeerVideo` attaches to live tracks without restarting capture. `CallUI` adds an incoming call screen, a presentation that preserves the current route and a paged grid for participants.
- `ConversationMessage` can display a reaction from the conversation and independently highlight the viewer's `selectedReaction` in the menu.
- `HTTPClient.send(…, directOnly: true)` keeps a request at its original endpoint, including after an authorization refresh. It refuses to forward private headers or a request body to a redirect target.
- `ThreadInspector.scrollID` lets a profile or detail start at the top when the inspected item changes. The inspector owns its viewport so the last section stays reachable in both the compact reader and the side panel.
- `Keyed(identity:)` gives part of a view a new lifetime when its key changes. Editors and readers can discard the previous item's state without resetting navigation. `PerAccount` uses the same boundary.
- `QuickSend` adds a row of up to four recipients to a share control on the web, Android and iOS. Hold and slide to pick a person, or tap for the full picker. `HoldPicker` and `HoldOption` support other anchored action trays.
- The `Shopping` module provides `VariantPicker` for a product's options and `BasketLine` for changing quantities, removing unavailable items and reviewing price or stock changes. `ListingCardGrid(density: .catalog)` fits a pair of product tiles in 292 points and up to six per row.
- BloomUI’s `StayFilters` provides a filter trigger, sections, footer, price and area ranges,
  options for amenities, rooms, features and floors, availability dates and an offering badge.
  Import the module in a Bloom view to use the controls on the web, Android and iOS.
  Existing language nodes and tokens keep their current behavior.
- `web.staticDocuments` adds public HTML and JSON-LD from package files to fixed app routes at build time. The generated Worker keeps the app, its metadata and its indexing and security policies.
- `web.noindex` now also accepts `{ "paths": ["/account"], "follow": false }` for `noindex, nofollow` on selected app routes and app 404s. A list keeps its previous behaviour.
- A widget can keep its existing Android receiver class when migrating to Bloom. Set
  `androidReceiver` to its fully qualified class name to preserve launcher placements.
  Widgets that omit it keep their generated class names.

### Changed

- On a TV, up on a playing video's picture now goes to the player's actions (Like first), as it already did when paused. Down is still the next video. Up is the previous video only in a player without actions; the remote's previous and next media keys still page.
- `TVShell`'s rail now closes the way it opens. The names stay while it narrows and are cut by its edge, and the focused row's pill narrows with it, instead of the names disappearing before the rail moves. `TVRailItem` takes `named:` for this.
- `TVShell`'s rail is now entered on the destination in front every time, not on the entry the focus left it on (an account entry that opened a switcher, a destination left by Back). `.focusSection(false)` is the section that does this: it enters at its `.defaultFocus()` view every time, on Android and the web.

### Fixed

- On Android, a pressable view that reads or asks for its own focus (`.onFocusChange`, `.focused($x)`, `.defaultFocus()`) now hears it and takes it, whatever order the modifiers are written in. They were put inside the press, which is the view's focus target, where Compose's focus observer and requester reach nothing: a TV tile written `.focusable().onFocusChange { … }.onPress { … }` never knew it was focused, and its `.defaultFocus()` never took the focus.
- On Android, a long HTML document stays visible when scrolled behind glass controls. The controls sample the composited viewport while a document is present.
- On Android, a view whose size changes under `.animation(…)` no longer shows its new size for one frame before the change plays. A TV rail no longer flashes closed before it narrows.
- Android lists and detail pages with their own top toolbar now start below that toolbar. A hidden route toolbar no longer adds a second status bar and toolbar gap or reappears while one reader replaces another.
- With `adaptiveControls`, the Android top toolbar, scroll edge and photo viewer keep the same baseline on a root screen and when pushed. The classic stack retains its inset.
- On the web, `ConversationMessage` keeps the same focusable message when the selection or a reaction changes. A message menu opened after render inherits the conversation’s adaptive touch controls, including when a short window puts the menu beside a photo.
- Clipped thread lists keep their normal scroll owner and sticky toolbars on the web. A bounded workspace keeps its viewport when the sidebar moves into the drawer. Adaptive mail messages use the panel width with matching insets on both sides.
- On the mobile web, holding and dragging across a list keeps selecting rows when the first row switches to selection controls. A swipe before the hold still scrolls.
- On the web a trailing sibling, such as a confirmation dialog, no longer suppresses earlier root views' tasks or change handlers in the same branch.
- iOS builds now keep the fetch when a view uses a keyed `@Query` or an SDK's `QuerySpec`. Readers share work, observe cache updates and stop polling when the view leaves. The same screens can display in-memory pictures with `imageSource` and refresh a paginated scroll view.
- A picker with an optional selection on iOS can start with a placeholder and deliver a non-optional value when someone chooses an option.
- Shared sign-in screens can call `Browser.clearFragment()` on iOS. It leaves native navigation alone, as native screens have no web address.
- On Android, Back from a full-screen screen (a TV's player) now gives the focus back to the card or Button that opened it. The screen under it stopped being placed before the player had taken the focus, so the card lost it without leaving and the focus came back on the view nearest where it was, often in another row, or on the page's first control.
- `TVShell` now gives the focus to its `cover` when the cover comes, and closes the rail under it. Before, the rail's entry that opened the cover (a sign-in, a profile picker) went out of reach with the rail and nothing held the focus: the D-pad moved nothing and no control of the cover showed its focus.
- On Android, a screen that draws the next video in the same place (a TV player's pager) now gives it a picture of its own. A contained clip gets its rounded box again, and no frame of the last video stays around a picture of another shape.
- The web renderer now accepts `.truncation` on `Text` and `RawText`. A single line can keep its start, its end or both, or clip at its edge without an ellipsis. This restores web builds of `TVShell` with the compact rail.
- On the web, `TopToolbar` aligns a short title with its longer subtitle when asked for `.titleAlign(.start)`. A floating status stays legible as list rows scroll behind it without adding a capsule or changing the edge of the toolbar.
- A pressable toolbar title keeps its button role for assistive technology even if the screen applies its presentation or heading level last.

## 2.12.0

### Added

- On iOS, `Table` and the BloomUI `DataTable` built on it now draw headers,
  aligned cells, sortable labels, selection and empty states. Columns can fit
  their content, share space or drop out as the table narrows.
- A computed text colour keeps a SwiftUI text run intact in a highlighted line.
- In generated Swift, a responsive stack keeps its own axis and spacing, a
  renderer registry can mention views, and optional JSON reads, rounded
  numbers and notification payloads keep their declared types.
- A composer using `FileDrop(onTargetChange:)` on the web now builds on
  iOS with the same child view. Native file selection stays with the picker.
- Cards drawn by a chat or detail view now carry their header, title,
  description, body and trailing actions into SwiftUI.
- A form in SwiftUI can use `Field` for its label, help and error state,
  and `ChipRow` to keep a horizontal selection reachable at narrow widths.
- A screen can use a view with the same name as a route in another module.
  Generated Swift uses the selected declaration's arguments and content
  slots. Optional view builders preserve all their children.
- A sheet can remember its transition source outside a view. A standalone
  `BottomSheet` keeps its presentation settings and a `??` lookup with
  `await` runs only if its cached value is missing.

### Fixed

- On Android a helper returning `View?` now gives its caller the view selected by a final `if` or `switch`. The control appears in its slot, and a missing control leaves no gap. In a conversation this keeps Attach beside the message field.
- A centred Android toolbar keeps a standalone title visual in place while
  a trailing label expands or the window narrows. An empty title leaves no
  gap beside the visual. Text titles and stacked portraits keep their layout.
- In a short panel, adaptive composer suggestions scroll across one row so the
  welcome card above the editor stays reachable. Taller panels keep the list.
- SwiftUI now uses the editor's file previews, prompts and recording actions
  when a shared conversation supplies them.

## 2.11.0

### Added

- `ConversationEditor` binds a conversation draft to a shared editor with optional
  attachments, suggestions and dictation. `ConversationMessage` accepts quoted
  replies, a desktop action menu, reactions and temporary, nonselectable lines.
- A bounded `AppShell` can pair `keepRail` with `drawer: .reveal` and use
  `SidebarCloseButton` in its drawer. Pass `keepRail: threadSplit()` to keep a
  short landscape phone in a single pane.
- `.font(.hand)`: Bloom's handwritten face, Caveat (SIL OFL 1.1, `runtime/assets/fonts/Caveat-Variable.ttf`, its
  `wght` axis 400 to 700), a new token of the spec's `fontFamily` that a view names as it names `.mono`, on a text
  (`Text("now on TV").font(.hand)`) and on a run of one (`Text(Text("Oxy, "), Text("now on TV").font(.hand))`), at
  the size and weight it is set in. B0510 still refuses the display face only. Android ships the face in every app's
  assets (`fonts/Caveat-Variable.ttf`, beside `Caveat-OFL.txt`) and draws `TextFace.hand` in it, a run too (`TextRun(face:)`);
  iOS bundles it (`Caveat-Regular`); a web build declares Caveat (`Caveat-Variable.woff2`) and copies its file only for a
  page whose bundle names `'hand'`, never preloaded.

### Fixed

- On Android, `.flex(n)`, `.flex(share)` and `.grow()` on the root of a view a helper function returns
  (`func way(_ option: String) -> View { VStack { … }.flex(1) }`) take their weight in the stack that calls the
  helper, as on the web: `HStack { way("a"); Divider().axis(.vertical); way("b") }` shares its row equally. The
  helper's function has no `RowScope` or `ColumnScope`, so the weight was dropped and each way was as wide as its
  content (oxy's device sign-in); it is now the stacks' own parent data (`Modifier.bloomGrow(n)`), which Bloom's
  row and column read wherever the view is drawn. Held by the `flex_in_helper` golden and `FlexInHelperTest`.
- On Android, `.shrink(…)`, `.flex(.initial)` and `.basis(…)` written where the emitter has no stack scope (the root of a view a
  helper function returns, a view's body root, a slot its owner draws) are no longer dropped: a shrink is the stacks' own
  parent data (`Modifier.flexShrink`), which a row gives way by and a bounded column now gives way by too (after its rigid
  children, no taller than its content, as the column's own `.shrink` does; in a scroll it keeps its height), and a basis is
  `Modifier.bloomBasis(length)`, the length along the axis of the stack that lays the view out (its width in a row, its height
  in a column, nothing outside a stack).
- On Android, a wrapping row (`HStack { … }.wrap()`, and a `VStack` turned horizontal that wraps) is Bloom's own `FlexWrapRow`
  instead of Compose's `FlowRow`: it breaks lines and spreads them by `justify` as before, and on each line the children with a
  weight share the room the others leave, a helper root's `.flex(1)` (`bloomGrow`) included, which `FlowRow` never read. Held by
  the `flex_outside_stack_scope` golden and `FlexOutsideStackScopeTest`.
- Android glass controls in moving content sample their current position when
  a card finishes unfolding. Text above an action no longer shows through it.
- Android keeps attachment previews, suggestions and recording controls when
  an app imports `ChatComposer`. A keyboard moving the insertion point into view
  no longer pulls a sheet, opens a drawer or triggers a refresh.
- When a conversation drops a line, it also drops that line from the selection.
- Native screens can select `bottomToolbar` placement, keyboard behavior and scroll edge
  with a condition. SwiftUI keeps the scrolling content and toolbar controls mounted when
  those choices change. Generated Swift also disambiguates safe area insets on macOS.

## 2.10.0

### Added

- BloomUI's `ActionTile` accepts `accessibilityLabel` for a more descriptive spoken name
  and `fillsColumn: true` to take its grid column's width. By default the button keeps
  the caption as its accessible name and the tile stays 72 points wide.
- `.environment(adaptiveControls, true)` reserves 48 dp targets on Android for buttons,
  menu triggers, tabs and fields. Toolbar titles use the title or identity type size. A docked
  composer keeps the action and the final line of text aligned as the draft grows.
  Android and iOS use the palette's text accent for the selected glass tab's glyph and label.
  iOS continues to use the system control sizes.
- `CallNotification` adds a silent local Android notification for an app-owned call with
  a system timer, a return action and a hang-up action. The app decides when to ask for
  permission. `show` returns `none` if notifications are unavailable or denied. On the web
  and iOS the app keeps its own in-app controls.
- BloomUI's `VideoCallStage` displays a remote participant and an optional local preview.
  With `tiled: true`, it reserves space above and below the app's participant grid for the
  title and controls.
- `CallScreen` and `CallControlsRow` accept `largeControls: true` for 56-point buttons with
  24-point glyphs. In this mode the voice screen adapts to short windows and keeps the
  running timer readable without announcing every tick.
- Import `CameraUI` and place a button or menu in `CameraSheet(presented:onCapture:)`
  to take a photo in the app. The same source opens a bottom sheet on a phone
  and a bounded dialog in a wide workspace. Use `CameraView` inside your own host.
- Choose `.menuStyle(.prominent)` for a short list of actions with larger icons.
  A `BottomSheet` can set its backdrop independently of its own fill.
- BloomUI's `CheckoutSheet` accepts a custom order summary in `header`. Omitting it keeps the
  merchant heading. A summary that already contains the whole quote can pass empty lists
  for both items and totals to omit the order group. Use `methodSummary` to show the
  selected method. If it becomes unavailable, the picker offers the remaining choices.
  Radio rows expose their checked state. Use `selectedCheckoutMethod(_:in:)` to verify
  the selection again when the customer confirms.
- Write UTF-8 text to a local document with `FileWriter.appendText(_:)`. A writer can mix text and byte slices before finishing the file.
- `InlineTextBlock` keeps the native editor and its selection in place while a document is edited. Titles submit on Return. A paragraph can include line breaks and submit with Command or Control and Return.
- SwiftUI now renders `Command`, `CommandGroup` and `CommandItem`. The palette filters grouped or individual commands,
  accepts a bound query and custom filter, skips disabled commands during keyboard navigation and runs a choice after
  dismissal. `Kbd` displays Apple key symbols and a separate key cap for each step in a sequence.
- `Breadcrumb` and `BreadcrumbItem` support links, actions, custom titles, separators and context menus on iOS. Long trails
  scroll horizontally by default. With `.collapses()`, earlier pages move into a menu as the available width shrinks.
- Hosts on iOS can now define and share a `QuerySpec<T>` with its key, enabled flag, freshness and retention times,
  retry and persistence options, and a typed asynchronous read that accepts a `TaskSignal`. Creating a descriptor
  starts no request. Keyed query observation and imperative cache fetching remain unsupported on iOS.
- Set `app.supportsTablet` to `true` in `bloom.json` to build one iOS app for iPhone and iPad.
  The Xcode project and the XcodeGen spec declare all four interface orientations on iPad.
- `app.debugCleartextHosts` declares extra plain HTTP hosts for native debug
  builds. Use `["localhost"]` for a local service. A release keeps just the
  hosts explicitly declared for every build.
- `RasterMap` draws local tiles and positions markers inside the visible part of the map. `CanvasPanels` keeps the inspector and map together as a side panel becomes a sheet.
- `PanelScroll` measures a persistent toolbar and resets the list position when its scroll ID changes. `ShellPanel` keeps search or a primary action in reach while the list moves behind the controls.
- `PhotoCover` can share a measured `PhotoCaption` with the toolbar so that a long title has room to wrap. `AppShell(keepRail: true)` retains a compact sidebar while a reader is split.
- iOS apps can opt into an iPad layout with `supportsTablet`. The iPhone orientation policy stays the same.
- `CanvasPanels` can choose a shorter opening group on small phones with `compactPreviewHeight`. `panelScrollPreview` includes the drag handle, header and search bar in the opening height.
- In-page toolbars on iOS give actions the regular navigation bar size while retaining their own material.
- A sidebar badge uses the app's `sidebar.activity`, `sidebar.newOne` and `sidebar.newCount` translations for its accessible label.
- BloomUI adds `PanelAccessoryDialog` and `TrayState.showAdaptive()`. A draft can use the panel dock in compact layouts and a dialog over the workspace in split layouts. `PhotoGrid(decoration:)` can show a favourite or type mark alongside the selection number.
- `Gallery(items).style(.adaptive)` selects a bounded desktop viewer on the web and a full themed page for touch and native viewers.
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
- `.onPinchBegan { p in … }` gives a view the starting midpoint in local coordinates on web, Android and iOS. The scale, velocity and rotation callbacks keep their existing signatures.
- BloomUI's `HeroFigure(prominent: true)` uses a headline caption, a regular glass action
  and tabular digits sized to the column. Use `HeroNumber` for the same figure on its
  own or `heroFigureFont(_:width:)` to select its type size.
  Pass `stableHeight: true` to `HeroNumber` to keep a stepper or keypad in place
  while the digits shrink to fit.
- Android stacks can preview Back with a reversible scale and fade. A compact thread opens its inspector as a full page and returns to the list or conversation that opened it. Wider workspaces keep that inspector beside the reader. During a depth transition the stack keeps only the direct predecessor ready for the return gesture. Covered content stays out of accessibility focus.
- `PanelRoute` distinguishes a tab root, a linked detail and a presentation.
  Details keep their source tab selected.
- `ActionRow` moves its labelled shortcut into the existing More menu when
  its row runs out of room. Glyph buttons fold by priority.
- `.dragIndicator(.handleOnly)` lets a sheet use its dismissal handle in
  place of the automatic toolbar close. The default stays `.visible`.
- `Icon(.voiceMode)` makes the Gemies voice-mode artwork available to
  every app without bundling a separate image.
- `Sidebar(railLabels: .visible)` uses a 72-point rail for short destination lists. `railLabel`, `railParent` and `inRail` let a library choose how groups and their children appear when folded. `SidebarToggle` shares the fold preference and keyboard focus with the full column and opens a temporary menu when space is limited.
- Primary and secondary destinations share the same horizontal inset in an expanded sidebar or drawer.
- `SidebarToolbar` keeps the controls at the trailing edge throughout a fold and leaves the focus ring of a title button visible.
- `CanvasPanels(waitsForPreview: true)` measures the first resting height of a bottom sheet before presenting its controls.
- `SidebarNavItem(trailingCount: true)` aligns unread counts at the end of expanded folder rows. The folded row keeps its icon badge and accessible name.
- `PanelSearch` shares the query, caret and keyboard focus between the sidebar and its panel through a `PanelSearchState`. `.caret` binds a text offset in UTF-16 units.
- `RasterMap(zoomAtGesture: true)` anchors zoom to the double tap or the midpoint of a pinch, accounting for space reserved by map panels.
- Views can observe a minimum window height alongside their width threshold on
  web, Android and iOS. `threadSplit()` keeps a single pane on short landscape phones.

### Changed

- `CanvasPanels` follows the finger below its resting height. `PanelScroll`
  hands off a downward pull at the start of its content. Supply `onShow`
  to drag an inspector open again from its summary. Custom scroll views
  can use `CanvasPanelContent` for the same gesture.
- On Android, a column respects the explicit height of a `.shrink(.never)`
  child inside a smaller clipping window. `TabContent` starts each fade at
  the correct frame and switches immediately with reduced motion.
- Story rings and add badges follow the active theme. Explicit palettes still
  override it. `StoriesTray(size: .xl)` grows pictures from 56 to 64, including
  loading placeholders and live rooms. Other trays keep their normal size.
- `ShellPanel` shares one surface between its `PanelScroll` header and its
  bottom toolbar. Reading lists scroll behind both gradients by default.
  Use `surface: .opaque` to reserve compact tool rows at both edges. A photo
  cover fades to the same maximum coverage as a list on Android and iOS.
- Panel tabs, actions and editors share a single bottom edge. On Android a
  component can switch `.screenScroll` between a bounded canvas and a reading
  viewport without recreating the toolbar.

### Performance

- Android opens a Gallery in its source window and starts the zoom with the thumbnail already on screen. The viewer measures the photo and toolbar separately, keeps the presenting page in place and limits blur to a smaller background layer. A list cell reused for another photo stays visible while the gallery is open.
- The web compiler keeps stable view identities out of unrelated model updates and checks optional view slots without constructing their contents. Conditional bindings share their derived value.

### Fixed

- ToolbarActions follows the measured button size when the window changes.
  ConversationBar fills the available conversation column even when a file
  drop target wraps the composer. The story viewer keeps its pages mounted
  when a story becomes seen.
- Local videos referenced through `resource:` play from the Android app's assets.
- On Android, an animated frame with a fixed width and height draws its current size on the first pass. Its content no longer flashes at the destination before the motion starts. A nested frame grows with the space its parent gives it.
- On Android, a stack's `.justify(…)` spreads its children over its least length in a scroll's direction, as the web's `justify-content` beside `min-height` does: `VStack { … }.justify(.end).frame(width: .full, minHeight: 300)` in a page that scrolls puts its children at the bottom of its 300 points instead of the top (Mention's TV hero). A row in a row that scrolls does the same over `.frame(minWidth:)`.
- Standalone Android apps that take photos or record voice notes link the
  file cleanup and text encoding routines used by `PickedDocument` and `FileWriter`.
  Importing the shutter from a package that also contains a voice recorder no longer
  adds the unused recorder’s microphone permission. Native apps keep dependencies
  reached through overloads, registrations and platform variants. Camera states
  such as `.starting` no longer enable background audio on iOS.
- In a composer with custom actions the standard dictation, send and stop
  controls now match the size of the adjacent actions. The empty prompt
  and a one-line draft share the same vertical center as the controls.
- Narrow mail readers stack the date and offer compact, labelled reply
  actions. Composer suggestions align with the draft on Android.
- `CoverHeader` centres the avatar cutout on the cover edge using half its
  diameter. An explicit `overlap` still controls the position.
- On Android a `Divider()` or `Divider(Text("OR"))` directly in an `HStack` is a vertical line without `.axis(.vertical)`, as the web draws it; its own `.axis(.horizontal)` still lays it across. A vertical divider in a row is as tall as the row's other children, not the room the row is given. A vertical divider with a label draws the label centred on the line, the line above and below it (`.align()` drops one of them).
- SwiftUI now accepts `.onDoubleTap { point in … }` and reports local coordinates in points.
  A double tap on a pressable view or text label runs only the double-tap action.
- The web Worker answers a request whose `Accept` takes no HTML (an ActivityPub consumer asking
  for `/@user` with `application/activity+json`) from the origin, never from the page it keeps for
  readers: mention.org served its cached profile page where the backend redirects to the actor.
- An imported `EnvironmentKey` keeps the optional model type of its private default. On the web,
  both `session?.refresh()` and `if let session { session.refresh() }` now call the Bloom method
  when a model is present.
- A floating top toolbar gives ordinary commands the same neutral glass on
  both sides, including menu triggers and commands nested in layout containers.
  Button groups keep one surface and explicitly prominent actions keep their role.
- An imported `EnvironmentKey` keeps the type of a private default built with an initializer.
  On the web, views reading its computed properties now call their getters without requiring
  a type annotation on `@Environment`.
- Web composers read each inline option independently. Checking the send
  state no longer recreates attachment menus. Web builds retain the shared
  spacing rules for an individual card header, body or footer.
- Android keeps protocols local to the type that declares them when two
  modules use the same name for different types.
- On iOS, `Text(…).label(…).onPress { … }` stays a text run, so a paragraph built from both plain and labelled
  runs compiles. SwiftUI now preserves each child’s spoken label and restores the press handlers that were lost
  when combining runs, including children without a label. Tapping an interactive run invokes its local callback.
  An actionable paragraph keeps its intrinsic size when centered or truncated, including on the last line.
  An explicit `.onPress` or `.link` on the paragraph keeps precedence over child actions.
- Swift now implements the off-web contract of `Browser`'s first-frame, language and page scroll APIs. In particular a session can read `Browser.interfaceLanguage` on startup without treating the system locale as an explicit request by a web host.
- On iOS the `.dialog($open, Dialog(…))` view modifier and typed breakpoint maps now compile. The dialog builds its content only when presented. A dialog with `.presentAt(.bottom, { md: .center })` opens as a centered card from 768 points up, respecting the safe area and the card's size limits. On smaller windows it uses the existing phone sheet.
- A dialog placed at `.start` or `.end` on iOS now opens against its reading edge. `.left` and `.right` stay physical in both directions. Side panels respect their width, keep the controls inside the safe area and leave scrolling to the panel when it uses `.scrollable(false)`. A scene overlay keeps the app palette at its point of presentation.
- The iOS `.onLayout` event reports positions relative to the enclosing stack, including moves without resizing. A selection that follows a row now stays with its label when a column opens or changes width.
- On iOS, `withTimeout` inherits the caller’s actor so handlers stored on that actor compile under Swift 6.
  Reaching the deadline now cancels the task and its signal, throws `TimeoutError` and drops late results
  even when the work ignores cancellation. Cancelling the caller reports `CancellationError`.
- Android and iOS debug builds now select `#if DEBUG` and the debug
  constants in `BuildConfig`, including when generating a project for IDE use.
  Regenerate with `--release` before assembling a release by hand.
- On Android the first view under an overlaid toolbar extends behind the status bar and camera cutout
  regardless of toolbar tone. Controls and pinned rows retain their safe area.
- Android measures a content-sized sheet with its toolbar, lets the active toolbar handle Back
  before dismissal and keeps the screen mounted as its backdrop or bottom bar changes.
- An untitled toolbar centres its search between its actions. Growing segments take the space
  left by fixed controls. A grouped section respects its parent stack's gap. Tabular figures
  retain their alignment through numeric transitions.
- A screen's own underlay participates in the glass backdrop inside its panel. Cards and
  split panels retain their own backing and system bar contrast.
- On Android and Apple platforms, `Search` lets readers clear a submitted filter in a floating
  toolbar and distinguishes Clear from Cancel. The action respects the app's `.onClearText`.
  The field keeps its height when the first letter makes Clear appear.
- On Android, search in a bottom toolbar preserves the latest text and selection
  when the screen publishes an earlier keystroke while the user is still typing.
- On Apple platforms, text, secure and phone fields now honor their control size, including
  the 56-point extra-large field.
- Android glass now samples the screen's soft scroll edge and the gradients between stacked toolbar overlays.
  Replacing the scroller keeps those layers in their original order. A control that moves, rotates or zooms back to its
  resting position now samples its original backdrop again.
- Android toolbar menu buttons pick up the photo or theme behind them as soon as the screen opens, even when
  the menu button is hosted in a separate Compose view. A separate dialog keeps its own backdrop.
- A story viewer can turn past a page whose items are still loading. `storyItemAt` returns `none` for an empty or out-of-range position.
- The Swift backend keeps pure functions callable from module-level constants when comments or
  strings mention a view, a task or a main-actor function. Calls inside string interpolations
  still inherit the required isolation.
- On Apple platforms, `Menu(...).presented($open)` opens a Bloom menu at its trigger. Both the trigger
  and the binding can open it. Dismissing it or choosing a row updates the binding. Disabled rows and
  `.keepOpen()` keep the menu open. Unbound menus still use the system menu.
- Swift's `Task.run` preserves the callback's actor when targeting iOS 17
  or macOS 14 without requiring newer runtime type metadata.
- Android uses one native editor state per bottom toolbar search or reply.
  The selection survives a delayed update from the screen. Send, Expand
  and Search read the current editor contents.
- On Android a centred title leaves room for the actual width of neighbouring controls,
  including groups and menu buttons. A button on the toolbar respects its disabled and
  loading states, custom icon size and long press.
- On a TV (Android), a page's vertical scroll keeps its start while the D-pad's focus is on a view the page shows whole there: an app
  starting on a hero's Play (Mention's Home) no longer scrolls its mark and the hero's title off the top to put Play at the pivot, and
  coming back up to the first screen brings the page back to its start. Past the first screen the focused row sits at the pivot, a
  third from the top, as before (`PageHeadPivot` in `Focus.kt`).
- `VirtualList` resolves computed properties on a row in `.itemKey` and `.itemType`,
  including through chained modifiers. Enum rows now keep distinct keys on the web
  when a live update inserts or moves an item.
- On the web, typing into an editor built by a view's helper keeps the same
  field, selection and on-screen keyboard. Changes read by the helper's
  children update those children in place, including when a toolbar asks
  for its editor through a view builder.
- Android home-screen widgets compile when a reusable child calls `.grow()` on
  its root. The containing row or column gives it the remaining space.

## 2.9.0

### Compatibility

- The language's `ListingCard`, `ListingCardGrid`, `Shelf`, `ShelfSkeleton` and `Carousel` nodes, with the `listingCardLayout`,
  `shelfLayout`, `arrowsPlacement`, `arrowsVisibility` and `carouselAlign` token sets and the `.arrows`, `.arrowsVisibility`,
  `.arrowsInset`, `.hidesUnavailableArrows`, `.dots`, `.round` and `.eyebrow` modifiers only they took, are gone from the spec: no
  runtime drew them (B0960 on the web, nothing on Android or iOS). The names are BloomUI's `Listing` module's views (`import Listing`)
  and its `Carousel` module's.
- The language's `WishlistCard` node, which no runtime drew (B0960 on the web, nothing on Android or iOS), is gone from the spec: the
  name is BloomUI's `Listing` module's view (`import Listing`).

### Breaking

- The language's `AgentLogRow`, `AgentLogShimmerText` and `AgentLogWorkingRow` nodes, which no platform drew (B0960), are gone from
  the spec: the names are BloomUI's `AgentLog` module's views (`import AgentLog`).
- The language's `AvatarAnchor` and `AvatarFlightLayer` nodes, which no platform drew (B0960), are gone from the spec. The names are
  now the standard library's `AvatarFlight` views, which take an `AvatarFlights` (`AvatarAnchor(flights:key:) { … }`).
- The language's `EvictionReportCard` and `EvictionTimeline` nodes, which no runtime drew (B0960 on the web), are gone from the spec:
  the names are BloomUI's `Eviction` module's views (`import Eviction`).
- The language's `FileMessage` and `StickerMessage` nodes and the `fileMessageStyle` token set, which no platform drew (B0960), are
  gone from the spec: the names are BloomUI's `MessageMedia` module's views (`import MessageMedia`), whose arguments replace the
  nodes' modifiers.
- The language's `RatingBar`, `RatingInput`, `PlaceReviewSummary` and `WriteReviewPrompt` nodes, the `ratingInputSize` token set and
  the `starLabel`, `valueLabel` and `labelWidth` modifiers, which the web never drew (B0960), are gone from the spec: the names are
  BloomUI's `Ratings` and `PlaceReviews` modules' views (`import Ratings`, `import PlaceReviews`), whose arguments replace those
  modifiers.

### Added

- `ActivityHeatmapDay(date:count:)`, the standard library's typed day of `ActivityHeatmap`: `.onPressDay { day in … }` is given one
  (`day.date`, `YYYY-MM-DD`; `day.count`) on the web and Android, checked as that type (before, a value of no declared type: a plain
  object on the DOM, the runtime's own class on Kotlin), and a graph's data may be a list of them (an app's own struct with a `date`
  and a `count` is still taken). Android's runtime day is now `HeatmapDay`, its own.
- BloomUI's `AliaLightMark` (`import AliaLight`): Alia's fixed point of light for compact controls, ported from the Gemies SDK's
  mark and drawn by the web, Android and iOS from one `.bloom` source: a halo of Alia's teal at a tenth (30 of 32 units) round a core
  (25 of 32) lit by a four-stop radial gradient centred 37% across and 32% down, reaching 68% of the core. `size` 20 by default.
- Android: `.anchor(…)` is the point a view's `.scale` is about, as its `.rotation` already was (`bloomScale(…, anchor)`), and under
  a timing or a `.keyframes` track the motion's layer scales and turns about it (`bloomMotion(origin:)`): a chat bubble's arrival
  grows from its corner, as on the web. The modifier-coverage probe writes `.anchor` after a `.scale`, its only meaning.
- `.keyboardShortcut` draws on Android a chord written in the key's text (`"Shift+Enter"`, `"Mod+K"`: its modifiers the shortcut's
  flags, `Mod` the command key, Ctrl or Meta) and `.scoped`, a shortcut that fires only while the focus is inside the view (a find
  bar's Enter and Shift+Enter; `Modifier.bloomScopedShortcut`), as the DOM does. Before, both were reported as not drawn. A key
  sequence (`"g h"`) is still the DOM's only.
- The Compose build's launch window (`bloom build android`, `bloom-native --android-project`) is the app's splash, as
  expo-splash-screen drew it: `splash:` (or the page of `colorPreset:` in each scheme) behind `splashImage:`, centred and drawn
  `splashImageWidth:` dp wide (new, by default 100). Before Android 12 it is the window of the activity's launch theme
  (`BloomLaunch`); on 12 and later it is the system's splash (`windowSplashScreenBackground`, and the image as
  `windowSplashScreenAnimatedIcon`). Before, the build ignored all three and launched on a plain white window.
- `AvatarFlight` in the standard library: avatars that fly from one place on the screen to another instead of vanishing from one and
  appearing in the other (a chat's greeting avatar into its header, a group's avatars joining it), ported from the old kit's
  `useAvatarFlights`. `AvatarFlights` holds a screen's flights, `AvatarAnchor(flights:key:) { avatar }` is an avatar's box,
  `AvatarFlightLayer(flights:)` draws them over the screen, and `await flights.launch([AvatarFlightSpec(key:from:to:)])` starts them,
  on the old kit's arc and timings (800 ms; `avatarJoinFlights` shrinks into the target's centre and merges over 950 ms, 120 ms
  apart). Drawn on the web (a top-layer popover, Web Animations) and Android (graphics layers, a box over the screen); iOS draws the
  anchors and flies nothing yet. The spec's `AvatarAnchor` and `AvatarFlightLayer` nodes, which no renderer drew, are gone.
- `view.badge(Badge(…))` is drawn on Android and iOS: the badge on the corner its `.placement` names (the top right by default), its
  edges 4 past the view's, physical corners whatever the direction, as the kit's attached badge; the view keeps its size and place and
  the badge takes no room. Android draws the runtime's `BloomBadged` (the badge's corner read from its node, `Badge(placement:)`), iOS
  `bloomBadge(_:)` (an overlay at the corner, `Badge.placement(_:)`). Before, Compose reported "the runtime has no `bloomBadge`".
- Glyphs for seventeen sites' marks, Remix's, outline and filled, those with a brand colour declared with it (`Icon(.gitlab.brand)`):
  `.amazon`, `.apple`, `.discord`, `.dropbox`, `.facebook`, `.github`, `.gitlab`, `.google`, `.linkedin`, `.microsoft`,
  `.notion`, `.reddit`, `.slack`, `.spotify`, `.tiktok`, `.twitch` and `.twitterX`.
- `Browser.canOpen(_ url: URL) -> Bool`: whether something on this device opens a URL (React Native's `Linking.canOpenURL`), so
  an app offers a call (`tel:`) or a text (`sms:`) only where one can be made and leaves them out on a tablet with no phone app.
  Android resolves an activity for it (a view; the dialer's `DIAL` for `tel:`, a `SENDTO` for `sms:`, `smsto:`, `mms:`, `mmsto:`
  and `mailto:`), iOS asks `UIApplication.canOpenURL`, and the web says true for `http`, `https` and `mailto`, and for a phone's
  schemes on a phone alone (`navigator.userAgentData.mobile`, else a phone's user agent). The app lists the schemes it asks about
  in `queries:` (`.scheme("tel")`): iOS's `LSApplicationQueriesSchemes`, as before, and now Android's `<queries>` intents too.
- What changes for an app already built: one whose `queries:` lists a `.scheme("x")` now also names a view intent for `x:` in
  Android's `<queries>` (it sees more apps, and asks no permission); an app that lists no scheme is unchanged.
- BloomUI's `CategoryBar` (`import CategoryBar`): categories as glyphs over labels in a strip that scrolls sideways, one chosen through a
  binding, a trailing view pinned after it; a tablist whose arrows choose the item they reach. Ported from the kit's component onto
  `ChipRow`. The web's previous and next buttons over the fades are pending a scroll-edge API.
- BloomUI's `ColorSwatchPicker` (`import ColorSwatchPicker`): a wrapping row of colour swatches, one chosen, on `ChoiceList`, from one
  `.bloom` source on the web, Android and iOS. `ColorSwatchPicker(label:value:colors:onValueChange:names:size:disabled:)`; the chosen
  swatch is ringed in the text colour 3 off its colour; one keyboard stop, the arrows move, Return or Space choose; each swatch said by
  its name. `ColorSwatch(color:chosen:size:)` draws one on its own.
- `Composer(…).autoFocus()` (or the option `{ autoFocus: true }`): the composer's field takes the keyboard's focus when the composer appears,
  on the web, Android and iOS. In a sheet it waits for the sheet to finish opening, as the original's `useFocusWhenPresented` did for the
  Ask Alia sheet.
- `TextEditor(…).focusWhenPresented()`: `.autoFocus()` that, in a sheet or dialog, waits for it to finish opening. The DOM waits for the
  panel's enter animations (`whenPresented`). Android's sheet provides `LocalSheetSettled`, which `AutoFocusOnce` waits for. SwiftUI's
  sheet sets `bloomSheetSettled` when its card's enter is done (`SheetEntry`), and `FocusWhenPresented` waits for it. A field's
  `.autoFocus()` is unchanged.
- `Avatar(…).live()` is drawn on Android and iOS, as on the web: a ring in the error colour inside the disc's edge (2 wide, 1 on a
  disc of 16 or less), cut to its silhouette, and past 16 across the LIVE pill on the disc's foot, hanging 5 below it (its word 10 at
  600, 7 on a disc of 32 or less, in the error colour's ink); `.liveBadge(false)` keeps the ring alone. The word is Bloom's own,
  `String.common(.live)` (`bloom.live`, in every language Bloom ships). Before, Compose dropped both modifiers and SwiftUI's returned
  itself.
- `Button(…).underline()` draws the line under its texts on Android (the label's own, and every `Text` of a view's button through
  `LocalUnderline`) and iOS (`bloomUnderline`, which `Text` reads), as the DOM's `text-decoration` on the button does.
- `TextEditor(…).size(…)` on Android is the field's rung, the room beside its text as the DOM's `.bl-tf-<size>`: 8, 10, 12 and 14 from
  `xs` to `lg` (`md`, the default, keeps its 12).
- `Device.current.name`: the name the person gave the device ("Nate's Pixel"), what a paired phone is listed under. On Android it is
  the system's device name (`Settings.Global.DEVICE_NAME`), else its Bluetooth name, else the model, with no permission asked; on iOS
  `UIDevice.name`, which from iOS 16 says the model ("iPhone") unless the app holds Apple's user-assigned device name entitlement;
  none on the web.
- The web's edge Worker tells the document origin the reader's country (ADR 0013, "Edge identity"): with the Worker secret
  `BLOOM_EDGE_KEY`, each origin request also carries `X-Bloom-Client-Country`, Cloudflare's `request.cf.country` for the reader
  (`XX` and `T1` as Cloudflare says them; none when the request has no country), and a reader's own value is dropped with the other
  `X-Bloom-*` headers. An origin that does not read the header sees no difference; without the secret nothing is sent.
- `FileDrop(onDrop:, onTargetChange: { over in … })`: told `true` while files are dragged over the content and `false` once they leave
  it or are dropped, only when that changes (SwiftUI's `isTargeted`), so a composer draws its "drop here" state. The web counts the
  drag's enters and leaves through the content's children and ignores a drag of anything but files; Android and iOS have nothing
  dragged over a view and never tell it.
- `ToolbarActions` gains `roomSource` (`.ownWidth`: the row's own width), `joined` (one ButtonGroup with More at its end), `size`,
  `disabled`, `moreIcon` and `label`, for a row of commands that is not a top toolbar's. BloomUI's `FormattingToolbar` is built on it:
  one folding mechanism in BloomUI; its row, sizes, tooltips, toggles and More menu are as they were, and `splitFormattingActions` is
  `toolbarActionLayout`'s packing.
- BloomUI's `GalleryPanel` (`import GalleryPanel`): the kit's `AiChatGalleryPanel` ported from its code to Bloom, so the web, Android
  and iOS draw it from one source. A chat workspace's wall of generated pictures in balanced columns (`distributeGenerations`), the
  fresh ones at the head of the first, each at its own aspect ratio with its download and more actions and its prompt on the media
  scrim; a press lifts a picture into a full-width row above the wall (`docs/gallery-panel.mdx`).
- BloomUI's `GuestPicker` takes a cap for each kind of guest (`limits: GuestLimits(pets: 2)`, over `max`) and the app's own title
  and line for any kind (`titles:`, `descriptions:` as `GuestTexts`); a kind left out keeps BloomUI's.
- BloomUI's `GuestPicker` in `HomeSearch`: adults, children, infants and pets as `StepperRow`s over a `GuestCounts`, the one-adult
  rule (`applyGuestCount`, `minimumAdults`) and a cap on adults and children together (`guestMax`), an optional note and "Close".
- BloomUI's `HomeSearch` (`import HomeSearch`), the housing search ported from the kit's components in `.bloom` on Bloom's bases
  (Button, Card, Chip, Badge, Tabs, Segmented, Grid, ListItem, TextField, Popover), so the web, Android and iOS draw one source:
  `HomeSearchBar(segments:activeSegment:onSearch:searchLabel:query:onQueryChange:panel:dismissible:)` (the 66 tall pill of
  segments, 1 by 32 separators that hide beside a filled segment, the accent search button that widens to its word while a segment
  is open, and the open segment's panel in Bloom's popover 12 under the bar, at its start, centre or end), `homeSearchSegments(mode,
  values:)` (rent, buy, stays and swap), `SearchModeTabs(value:modes:labels:style:)`, `PropertyTypePicker(value:)` (a search's
  eight kinds as toggle tiles, at least 96 by 92, up to four to a row), `PropertyTypeSelector(value:error:)` (a listing's nine, one
  chosen, at least 112 tall), `SavedSearchCard(title:criteria:newCount:alertFrequency:onPress:onEdit:onDelete:)`,
  `StaySearchCompact`, `StaySearchStep`, `StaySearchPanel` and `DestinationSuggestions(items:onSelect:heading:)` (a listbox whose
  arrows step over disabled rows, Return choosing on the web).
- `imageSource(bytes: [Int], mimeType:)` and `imageSource(base64:mimeType:)`: an image's source made of bytes in memory (a picture
  generated or received before it has an address, an attachment not yet uploaded), a `data:` URL that `Image(…)` draws on the web,
  Android and iOS as any other source. `base64Encoded(_ bytes: [Int])` is the standard library's one standard base64 encoder (with
  padding), public beside `base64URLEncoded`; BlurHash's and HTML's private copies are gone.
- iOS: `ActivityHeatmap(days)` draws on SwiftUI as on the web and Android (BloomUI's `ActivityHeatmap`): weeks of rounded cells
  coloured by the thresholds a day's count meets, in UTC and never by the clock, with `days`, `endDate`, `levels`, `emptyTint`,
  `colorScale`, `cellSize`, `spacing`, `weekStart`, `labels` and `onPressDay`, which is given the day as the standard library's
  `ActivityHeatmapDay`. The grid's arithmetic (Bloom's `heatmapGrid`) is held to the DOM's and Android's vectors. An app's own days
  (a struct with a `date` and a `count`) are made into `ActivityHeatmapDay`s by the Swift backend, as the Kotlin one does. Before,
  an app drawing one (Bloom's Demo, Gemies' agent page) did not compile for iOS: "cannot find type 'ActivityHeatmapDay'".
- iOS: `AudioStream` streams for real (it answered `.unavailable`): `AVAudioEngine` with the input's voice processing (echo
  cancellation, noise suppression, gain control) under the session's `playAndRecord` voice chat, the microphone cut into PCM16 frames
  at the stream's rate (24 kHz by default) for `onFrame`, the speaker pulled from the same jitter buffer as Android and the web
  (`prebufferMs`, 100 ms of quiet, `interrupt()` saying how much of the item was heard), the input's mute keeping the microphone open,
  the levels both ways, the session's interruptions as `.interrupted`, the loudspeaker or the earpiece unless a headset or Bluetooth
  device is connected (`activeRoute` following), and BloomUI's `AudioSession` leaving the category alone while a stream holds it.
- iOS: #2231's surface too: `stopReason` and `onStopped` (`.requested`; `.routeLost` when the media services reset or the route's
  device goes with nothing left; `.interrupted` when an interruption ends without letting the stream resume; `.failed` when the
  engine cannot run again) and `setOutputMuted` / `isOutputMuted` (the queue plays on silently, `outputLevel` 0).
- The iOS project writes `UIBackgroundModes` from what the app uses, as Android's manifest permissions are, and no key for an
  app that needs none: `audio` for an app that uses `AudioStream` (a call) or `LiveAudio` (a live room), so the call keeps
  sounding and listening when the person leaves the app or locks the phone, and `remote-notification` for an app that
  registers for pushes (`Notifications.pushToken`, `.onPushTokenChange`). `voip` is written by nothing: it is PushKit's VoIP
  push, which no Bloom API receives yet.
- iOS: the standard library's `HTML` works on iOS. Its sanitizer is HTML.bloom itself, compiled by the Swift backend into the
  runtime (`runtime/ios/Sources/Bloom/HTML.generated.swift`, which a test keeps equal to what the backend writes), so the web,
  Android and iOS read and clean a stranger's markup with one source; BloomUI's `HTMLContent` draws a `SafeHTML` in a `WKWebView`
  with the page's JavaScript off, a store of its own, a content rule list that blocks every load but the routed pictures (in place
  before the document loads) and every link opened outside.
- iOS: `Picker` (its options as children or a builder, `.placeholder`, `.size`, `.presented`, `.disabled`) on the select family's
  pill and list, SettingsSelect's (`BloomSelectField`, the detached sheet on a phone), and a `Meter`'s or `ProgressBar`'s
  `.barCorner(corner)`: BloomUI's ChartCards (AreaChartCard's period, BarListCard's rows) compile for SwiftUI, as on the web and
  Android.
- `.transition(.reveal)` on the item of an id'd list (`ForEach(files) { f in FileRow(f).id(f.id).transition(.reveal) }`): an item the list
  gains grows from nothing to its height while its content comes down (400 ms decelerating, fading in over 240), and one it loses stays in
  place, inert, while it collapses away (225 ms accelerating, fading out over 160), then leaves. Only a change plays: a list's first rows,
  and a list none of whose items stayed (a page turned), are drawn as they are; with reduced motion nothing plays. The web plays it in CSS
  (`transition.ts`, `@starting-style`, the height where the browser interpolates it), Android with `BloomItems` (`ItemPresence.kt`). The
  timings are the new motion tokens `reveal`, `revealFade`, `conceal` and `concealFade` (on the new `decelerate` and `accelerate` curves).
  `DataTable(animatesRows: true)` plays it on its rows, as the kit's storage table did.
- `Icon(.lockUnlock)` (`.lockUnlockFill`): an open padlock, Material's `lock_open_right`, for a "No sign-in" mark (Gemies' connectors
  store drew Remix's lock-unlock), on the web, Android and iOS.
- BloomUI's `MapOverlays` (`import MapOverlays`), ported from the kit's map chrome in `.bloom` on Bloom's Button and Checkbox:
  `MapControls(axis:align:onLocate:following:onZoomIn:onZoomOut:canZoomIn:canZoomOut:onTiltChange:tilted:content:)` (a column of
  large round outline buttons 8 apart: find me, zoom in over zoom out, tilt, then the app's own) and `MapSearchAreaButton(onPress:
  asYouMove:label:disabled:)` ("Search this area", or the 40 tall "Search as I move the map" pill with its checkbox), for an app to
  stand over `MapView` in its own `ZStack`.
- The spec's `modifierPlatforms`: the modifiers that mean something on some platforms only (`cursor` and the `document*`
  modifiers are the web's), accepted and drawing nothing elsewhere by design, each shown in its docs as `Platforms:`.
  Every other modifier is drawn on every platform, which `scripts/check-modifier-coverage.mjs` holds with an allowlist
  of the gaps and their owners.
- `NavigationStack(root:, beside: [Route…])`: a route drawn beside the screen that opened it, through the beside sheet's panel (the
  same as `.sheet(…, { beside: true })`): where the stack has room for a 480 opener, the gap and a 320 companion (a window of at least
  1024 by 512), the trailing companion with no scrim, its opener shrinking in flow and keeping its state; where it has none, an
  ordinary pushed screen, never a sheet. Its address and history entry are its own, Back returns to the opener, a resize moves it
  between the two, and a direct link with no opener shows it on its own. The web and Android draw both presentations; iOS pushes it.
- BloomUI's `NotificationCenter` module, the kit's notification centre and bell ported from their code, drawn on the web, Android and
  iOS from one `.bloom` source: `NotificationBell(items:unreadCount:onAction:onMarkAllRead:)`, a plain icon Button with the unread
  count on its corner (`.badge`, `99+`) and the centre in a popover under it, 440 wide; `NotificationCenter(items:onAction:onMarkAllRead:)`,
  the unread line and "Mark all read", tabs (All, Mentions, System with their counts) and each `NotificationItem` as a row (its
  status disc or person, title, description, time, unread dot, actions), read state kept here as well as told to the app.
- `.onTap { point in … }`: a single tap on any view, given where it went down, from the view's top left corner (`point.x`, `point.y`:
  px on the web, dp on Android, points on iOS), for a view whose taps are places (a live screenshot whose taps are clicks at the same
  point, a map, a canvas). The web hears the pointer's click (not one the keyboard makes, which has no point), Android Compose's
  `detectTapGestures(onTap)`, iOS `onTapGesture(coordinateSpace: .local)`; a tap on a control inside the view is the control's, and the
  view is made no button (an action stays `.onPress`). Before, only `.onDoubleTap` gave a point.
- `PhotoLibrary.save(bytes:name:mimeType:)` saves a picture or a video the app holds as bytes (a canvas's render) into the device's
  photos, and `PhotoLibrary.save(_:name:mimeType:)` also takes an `https:` address, downloaded first: Android writes it into
  `MediaStore` (no permission on Android 10 and later), iOS adds it through Photos (asking only to add; the Info.plist gets
  `NSPhotoLibraryAddUsageDescription` when the app saves), the web downloads it (another origin's image fetched first, as a
  browser downloads only its own). iOS had no `PhotoLibrary.save` before. A remote address passed to `save` used to fail on
  Android and download nothing on the web for another origin.
- `PhotoPicker.pick(limit:filter:)`: `limit: none` picks as many as the person chooses, and `filter: .images` (`.videos`) offers only
  photos (videos) from the library: Android's `PickVisualMedia.ImageOnly` (`VideoOnly`), iOS's `PHPickerFilter`, the web's
  `accept`. The default stays one item, photos and videos.
- BloomUI's `CallScreen` takes a `backdrop`, the original call screen's: a decorative layer over the stage's paint, behind the caller
  and the controls, filling the stage, taking no touch and out of the accessibility tree, so an `AmbientField` driven by the call's
  levels shows behind the call (`CallScreen(…, backdrop: AmbientField({ input: stream.inputLevel, output: stream.outputLevel }))`).
- `.replacesRootToolbarLeading(active) { view }`: while `active`, the root screens inside lead their top toolbar with the view in place of
  the shell's control (`.rootToolbarLeading`, `AppShell(menuButton: true)`'s and `SidebarMenuButton`'s menu button); once it is false the
  shell's is there again, as it was. A state with its own way out (a selection's close, the welcome's close) takes the menu button's place
  for as long as it lasts, through the environment, never both and never rebuilt by the app. The DOM and Android draw it (Compose reads
  the control around where the value is provided); iOS draws no shell's control yet.
- `RadialGradient`'s `center:` takes SwiftUI's `UnitPoint(x: 0.37, y: 0.32)` beside the named points: a centre by its fractions of
  the box, for a light's highlight off the middle. The DOM draws it as `radial-gradient(… at 37% 32%)`, Compose as the brush's
  centre and SwiftUI as its own `UnitPoint` (BloomUI's `UnitPoint` is SwiftUI's).
- `RadialGradient(colors: [.primary, .clear], center: .center, startRadius: 0, endRadius: 120)` and `RadialGradient(stops: […], …)`,
  SwiftUI's: a fill of theme colours in circles round a unit point of its box, the first at `startRadius` points and the last at
  `endRadius`, over the space it is given. Drawn by the web (`radial-gradient()`), Android (`Brush.radialGradient`) and iOS
  (`RadialGradient`).
- BloomUI's `RangeSlider` (`import RangeSlider`): two values on one track, `RangeSlider(value:min:max:step:keyboardStep:size:title:label:
  lowerLabel:upperLabel:formatValue:onCommit:disabled:)` over a `SliderRange(lower:upper:)`, ported from the kit's slider in `.bloom`:
  the 32 region, a 6 rail (4 small, 8 large) tinted between the thumbs, 20 thumbs (16, 24) whose centres are their values' places and
  never pass each other, placed by the track's flow from the first frame; a drag takes the nearer thumb, snapped to the step, and
  commits on letting go; each thumb is a stop its arrows move.
- BloomUI's `ChoiceList` (`import ChoiceList`): a few choices the app draws, one chosen, `ChoiceList(label:value:options:onValueChange:
  axis:spacing:wraps:disabled:content:)`: one stop (the chosen option), the arrows moving the focus without choosing, Return or Space
  choosing (the chosen one too), Home and End on the web; a listbox to a screen reader.
- `.rootToolbarTrailing { view }`: what ends the top toolbar of every screen drawn inside, after the screen's own actions, root and pushed alike
  (an app's notification bell on every page and in the conversation), the counterpart of `.rootToolbarLeading`. A sheet's, a dialog's, a
  section's and a media's toolbar draw none; `none` on a screen takes it away there. The DOM and Android draw it; iOS accepts it.
- `ScreenPrimaryAction(…, visibility: .alone)`: an action drawn only while its screen's panel is alone (below `lg`), as the kit's
  `primaryActionVisibility="alone"`; a split's Map/List switch is not drawn at the panel's foot where both panels show. `.always` stays
  the default.
- `String.foldedForSearch()`: a text as a search reads it, its accents taken off and lower-cased in the person's language, the fold
  `localizedStandardContains` matches by, public so a host that searches its own text (a thread's find bar) matches as Bloom's search
  does («Reunión ÉCOLE» is «reunion ecole»), on the web, Android and iOS.
- `SoundPlayer` plays speech the person asked to hear (a reply read aloud, a voice note): `use: .speech` plays at the media volume and
  holds the app's sound while it plays (a video playing with its sound yields, the person's music pauses, and both come back when it
  ends or is paused; another source that takes the sound ends it). `pause()` holds any sound where it is and `resume()` goes on from
  there (`isPaused`); `failed` says the last play ended because its source would not play (an address that failed, a format the
  platform cannot decode, a browser that refused to start it), so the app can say so. Android plays speech as media speech with the
  audio focus for a while, given back while paused; iOS in the playback category's spoken-audio mode; the web as a ringtone holds the
  sound. An effect, a call's tone and a ringtone play as before.
- The space scale's `340` (`.minCellWidth("340")`, a skills grid's least card width), on the web, Android and iOS; and a web build
  lowers `Grid(…).flow(…)` to the DOM runtime instead of failing with B0960.
- `TableColumn(…).hiddenBelow(w)` and BloomUI's `DataColumn(hiddenBelow:)`: the column and every cell under it drop out while the
  table itself is narrower than `w` (a token or points), their track's room going to the other columns: a storage table's date and
  size in a narrow settings pane, decided by the table's width and never the window's. Android measures it (the column is no track and
  its cells are neither measured nor drawn); the web asks CSS. Up to the twelfth column.
- A test target declares itself beside its files, as a module does: `Tests/<Name>/Module.bloom` holding
  `let module = Tests(dependencies: […])`, read with `.modules(in: "Tests")`. A package may give `.modules(in:)` once per
  directory. BloomUI's `ui/Package.bloom` keeps no list of test targets, so two pull requests that each add one never
  collide there.
- Android draws `TextEditor(…).showCount()`: the count of characters under the field at its trailing end, `count/maxLength` or the
  count alone, in the faint text (the error text while invalid), as the web does. iOS does not draw it yet.
- BloomUI's `WishlistCard(mark:)`: a short text (a folder's emoji) beside the name in the glyph's place, at its size, decoration as the
  glyph is; the glyph wins when both are given. `wishlistMark` is its tested rule.

### Changed

- The compiler's tables from the spec (its names, the token parameters its tests probe, the Swift token names and the Swift
  backend's node table) are written at build time by the crates' build scripts, with Node or Bun, and no longer committed:
  building the compiler from source needs one of them on PATH. Every pull request that touched the spec conflicted with
  every other one in the committed tables.
- Kotlin: `Popover(…).frame(width: .full)` is `BloomPopover(viewWide = true)`, as wide as the view; with no width the popover is as
  wide as its content.

### Performance

- Internal: `bloom_lang`'s integration tests are one test binary instead of one per file (130), so a
  build directory holds about 130 fewer 115 MB executables and a pre-push links one of them.

### Fixed

- `.ring(…)` on Android as the web draws it: `.none` is no ring (it emitted a `Colors.none` the theme has not), and the offset is
  honoured (`bloomRing(…, offset =)`), passed by name so a view's `.corner(…)` never collides with it (kotlinc refused both).
- `bloom check` refuses a string among a menu `Section`'s arguments, which are its rows (the web drew it as a row, Android passed it
  as the section's selection): its heading is `.title(…)`.
- Android compiles an app's public type named as a runtime class (Inbox's `ComposerAttachment` beside the runtime's
  `so.oxy.bloom.ui.ComposerAttachment`, renamed in Inbox#401 to get past kotlinc). Another module's file star-imported both
  packages and kotlinc called the name unresolved; the app's type is now imported there by its name, and the runtime's classes the
  backend writes for a composer's files and suggestions are written by their full names. `scripts/compile-goldens.sh` now also
  compiles golden packages of several modules (`tests/golden-packages`), this case the first.
- Android: `.font`, `.weight`, `.leading` and `.tracking` on a stack or a view of the app are handed to the texts inside it
  that name none (`BloomTextTraits`), as the web's inherited font. They were reported and dropped, so those texts were drawn
  at the body's size on Android only.
- `.borderStyle(.dashed)` and `.borderStyle(.dotted)` on iOS: the view's own `.border` is dashed (three widths and three) or dotted
  (one and one), round with its corner, as Android and the web draw it (React Native's `borderStyle`). Only the view's own border
  takes it, never a border of the views inside it. The modifier-coverage probe writes it after a `.border`, its only meaning, and
  measures it drawn on all three platforms.
- Android: `Browser.open(url)` hands a URL that is no web page to the system app that takes it, as React Native's
  `Linking.openURL`: `tel:` to the dialer (`ACTION_DIAL`, never a call, so no permission), `sms:`, `smsto:`, `mms:`, `mmsto:` and
  `mailto:` to the app that writes it (`ACTION_SENDTO`), any other scheme to the app that views it. Before, every URL went to a
  Custom Tab, which cannot dial. A web page still opens in the Custom Tab. `Browser.canOpen` asks with the same intents.
- Android draws `HoverCard`'s card (`BloomHoverCard`, the DOM's `hover-card.ts`): the trigger as it is, and the card against it
  while `.presented($open)` holds or a mouse or a pen rests on the trigger 400 ms (150 ms to leave), never on a touch; `.padded(false)`
  leaves the card's own surface bare, `.side`, `.align`, `.disabled`, `.label` and `.testID` are read. It drew the trigger alone.
- A `Group`'s screen chrome (`.title`, `.toolbar`, `.subtitle`, `.onBack`…) is its screen's on Android, as a stack's is, and its
  `.testID` each of its views' (SwiftUI's); both were reported.
- `BottomSheet { … }.id(v)` makes what the sheet draws a new view for a new `v` on Android (`key`) and iOS (`.id`); it was refused.
  `.keyboardAvoiding()` writes its `true` on Android, and `.keyboardAvoiding(false)` lets the keyboard rise over the sheet's
  content on iOS, as Android does.
- `Option(…).foreground(…)` is the option's ink on Android: a segment's label and glyph, a radio row's label.
- `TopToolbar(…).headingLevel(none)` takes the heading off the bar's title on Android, as the web does; a level keeps it one
  (TalkBack has no levels).
- Android tags a dialog by its `.testID("…")` and `.id(key)` (the runtime's `BloomDialog(testID:)` on its body, the DOM's `data-testid`
  and `data-bl-id`): Compose wrote nothing for either. Who writes them today: `Dialog.testID` Inbox (search-list/SavedSearchBar.bloom,
  search-list/SearchFiltersBar.bloom); `Dialog.id` no app a scan of Gemies, Mention, Allo, Inbox, Homiio, oxy and Peable found.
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
- iOS draws modifiers BloomUI's SwiftUI runtime took as `{ self }` or lacked (`scripts/check-modifier-coverage.mjs`), as Android and the
  web draw them: `Avatar(…).tint(.blue)` the initials disc's fill and letter (the DOM's `bl-avatar-<tint>`); `TextEditor(…).keyboard(…)`
  the keyboard it asks for (a `TextField`'s `KeyboardKind`); `VStack { … }.wrap()` children flowing onto further columns where its height
  is bounded (`BloomWrapLayout` along either axis); `Dialog(…).detached(false)` the window's sheet in place of the floating one a phone
  presents; `VirtualList(…).headerFitsContent()` the header at its content's height across the list. Who writes them today:
  `.headerFitsContent()` Mention (Activity/ActivityScreen.bloom, Jobs/JobDiscoveryScreen.bloom), Allo
  (allo-channel-screens/AlloChannelScreens.bloom) and Inbox (search-list/SearchListPanel.bloom, subscriptions/SubscriptionsScreen.bloom);
  the others no app.
- Android: `.onPressDay { day in … }` on an `ActivityHeatmap` compiles. The Kotlin backend bound the closure untyped and called it
  in place, so `day` had no type. It is now a typed value, `(ActivityHeatmapDay) -> Unit`, before it is called. The Demo example
  draws one, so kotlinc compiles it on every push that reaches Android.
- `imageSource(bytes:mimeType:)` and `imageSource(base64:mimeType:)` compile on Android: they are a module of their own
  (`ImageSource.bloom`, Bloom through and through) that an app calling them links with `SecureRandom`'s `base64Encoded`, where they
  sat in `Image.bloom`, which no native build compiles (kotlinc: unresolved reference `imageSource`). `BlurHash` and `HTML`, which call
  `base64Encoded` since it became the library's one encoder, link `SecureRandom` too. A native build links the standard library's
  module of an overloaded function an app calls (`imageSource$0$bytes$mimeType`), which it took for the checker's own sugar.
- iOS: `ActivityHeatmap(…).emptyTint(role)` of a colour role value builds its colour from the role's name, as a Shape's `.fill(role)`
  does: BloomUI compiled on macOS again ("no exact matches in call to initializer", the iOS apps job on main after #2354).
- iOS: `Array.encode(items) { item in … }` writes the array's type out (`[Item].encode(items, { … })`) as `Array.encode(items, codec)`
  already did: Swift cannot infer `Element` from `Array` alone, so the trailing-closure form did not compile.
- iOS: `for x in xs where condition` keeps its condition (Swift's own `where`): the SwiftUI backend dropped it and ran the body for
  every element, so the standard library's `HTMLElement.attribute(name)` answered the first attribute whatever its name.
- iOS: a local named as a member of its class shadows it from its declaration on: `var audio = VoiceAudio(…)` then
  `audio.setInputMuted = …` inside `func audio(…)` writes the local's field, not `self.audio`'s (Gemies' VoiceDevice did not compile).
- iOS: a `Shape`'s `.fill` and `.stroke` take a `ColorRole` value (`Shape("square").fill(chartColorRole(hue))`), as `.background(role)`
  does, so BloomUI's ChartCards (their legends' and stat tiles' swatches) compile for SwiftUI; Gemies' iOS build stopped on them. The
  iOS apps job now runs for a change to BloomUI's views (`ui/`) too.
- iOS: `Task.run { signal in … }` takes any closure, as on the web and Android, including one that calls a callback its own caller was
  given (Gemies' `VoiceClock.after`). Xcode's Swift refused it ("passing closure as a 'sending' parameter risks causing data races")
  while `work` was `sending`; it now crosses into the task in an unchecked box and still runs on the actor it was made on.
- iOS: `WebSocket` is used from any code, as on Android and the web: `connect`, `send`, `sendBytes`, `isOpen` and `close` are no longer
  the main actor's, so a program's value type (written `nonisolated` by the Swift backend, Gemies' `VoiceTransport`) opens and uses
  one, and an `AudioStream`'s `onFrame` sends its frame from the capture's thread. The events still arrive on the main thread.
- Android: a call takes the declaration its file sees. A name two modules declare as different kinds (an app's data
  `NotificationRow(id:kind:…)` beside NotificationCenter's internal row view `NotificationRow(item:unread:onAction:)`) took the
  view's parameters in every file once any file imported NotificationCenter, and kotlinc refused the call ("Mixing named and
  positional arguments"). Now a file's own module's declaration wins, else the one public declaration of a module it imports; another
  module's `internal` or `private` view or struct never takes part, for views and structs of one kind too.
- Kotlin: a `Popover` with `.frame(width: .fit)` is as wide as its content (at most the window less its gutters) instead of not
  compiling (`bloomPopoverDp(Length.fit)`, which no overload takes). Golden: kotlin_popover_fit_width.
- Android: a trailing closure takes the arity of the parameter it fills. `@PagedQuery(key:, initialPage:, nextPage:) var x: Page =
  { page, signal in … }` was written as `fetch = { page, signal, _, _ -> … }` (the four parameters of `nextPage`, the first
  function-typed parameter past the arguments), which kotlinc cannot type ("Cannot infer type for this parameter"); it is
  `{ page, signal -> … }`.
- The language's `ListingHeader`, `ListingHeaderAction`, `ListingPhotoGrid`, `HostCard`, `AmenityList`, `MortgageCalculator`,
  `ListingActionBar`, `RentalActionCard`, `SaleActionCard`, `PriceEstimate`, `PricePerAreaComparison` and `RatingSummary` nodes, the `listingHeaderSize`,
  `listingPhotoLayout` and `mortgageLayout` token sets and the `.price`, `.downPayment`, `.years` and `.annualRate` modifiers only they
  took, which no runtime drew, are gone from the spec: the names are BloomUI's `ListingDetails`, `ListingActions`, `PropertyInsights` and
  `RatingSummary` modules' views.
- The spec nodes `MailComposeSurface`, `MailRecipientField`, `MailQuoteToggle` and `NoteEditorToolbar` (and their `mailComposeStyle`
  and `noteToolbarSize` token sets and the `.minimized()` modifier) are removed: no runtime drew them, and no app wrote them. BloomUI's
  `Mail.MailComposeSurface`, `Mail.MailQuoteToggle`, `TagField` with its recipient options and `RichTextEditor`'s `FormattingToolbar`
  are what an app writes; the last node-coverage allowlist entries go with them.
- Web: a `Popover` whose `.side`, alignment or offsets change while it is shown is placed again, and one whose alignment changes in
  the same update as its binding opens where it says, never a step behind at the old alignment (a search bar's panel opening under its
  last segment opened at its start).
- iOS: the runtime builds again. `routeHref` (what `navigate(…)` goes to) indexed a `String` by what the runtime's own
  `firstIndex(of:)` answers, an `Int`, and Xcode stopped at "cannot subscript String with an integer range"; it splits the address at
  its `#` and `?` instead.
- `Dialog(…).frame(width:)` is drawn on Android: the card that wide (never past its `maxWidth`), a side sheet that wide, as the DOM's
  `--bl-dialog-width`; `.full` and `.auto` are the dialog's own width. It was reported.
- `BottomSheet { … }.sizing(.fill)` on iOS is SwiftUI's sheet at its large detent, as tall as its room, as on Android and the web; the
  SwiftUI backend wrote nothing for it.
- A web build lowers `TextEditor(…).showCount()` to the DOM runtime's counter (`m$showCount`) instead of failing with B0960.
- `ToolbarActions` measures a command's width from any of its glyph buttons, so a toolbar with no command always in More folds too (it
  folded only once More was shown), and announces a command as pressed, or checks its row in More, only when it is a toggle (`selected`).

## 2.8.0

### Compatibility

- The language's `TenancyTimeline`, `LeaseSummaryCard`, `RentPaymentList`, `MaintenanceRequestCard` and `DocumentList` nodes and the
  `tenancyLayout` and `rentOutstandingTone` token sets, which no runtime drew (B0960 on the web, nothing on Android or iOS), are
  gone from the spec, with the `@oxy.so/bloom-language/tenancy` entry: the names are BloomUI's `Tenancy` module's views
  (`import Tenancy`).

### Breaking

- The language's `SortablePhotoGrid` and `ListingQualityMeter` nodes, and the `onRetry`, `onAdd`, `addHint` and
  `imageVariant` modifiers only the grid took, which no runtime drew, are gone from the spec: the names are BloomUI's `SortableMedia`
  and `ListingEditor` modules' views (`import SortableMedia`, `import ListingEditor`).

### Added

- `ActivityHeatmap(days)` is drawn on Android, as the DOM draws it: weeks as columns of seven rounded cells (a quarter of the cell, 2 at
  least) coloured by the thresholds a day's count meets (`.levels`, 3/6/10 by default) over `.colorScale` (four steps of the primary
  colour by default) or `.emptyTint` (the muted fill), in UTC and ending on `.endDate` (else the latest day given, never the clock),
  `.days` back, from `.weekStart`'s weekday; `.cellSize` and `.spacing` (12 and 3), a 16 row of month names (10, the faint ink, the
  locale's or `.labels`'), a 26 column of weekday names when `.labels` gives them, and with `.onPressDay` each populated day a button
  named "date: count" handed the day. The app's days are its own structs with a `date` and a `count`. Before, `bloom check --platform
  android` stopped at "the `ActivityHeatmap` node is not supported by this backend yet".
- `TabItem(…).icon(.name)` is drawn on Android, as the DOM draws it: the glyph before the label, 18 across and 6 from it, in the
  label's ink. Before, `bloom check --platform android` stopped at "the runtime's `TabItem` takes no `icon`", so an app's tabs had
  to drop their icons on every platform (Homiio's roommates).
- `siteName:` (`App(…)` and `bloom.json`'s `app`): the short name the site goes by where `displayName:` is the app's full name
  (`"Inbosh"` beside `"Inbosh by Oxy"`). The web build writes it as `og:site_name`, `apple-mobile-web-app-title` and the web
  manifest's `short_name`; `application-name` and the manifest's `name` stay `displayName:`. An app that names none writes
  `displayName:` in all of them, as before.
- `AudioStream` (`stdlib/Bloom/AudioStream.bloom`): the microphone and the speaker as live PCM16 streams (24 kHz mono by default),
  for a voice call over the app's own `WebSocket`. `start(cancellation:)` asks for the microphone through `Permissions`, `onFrame`
  hears each 40 ms frame as bytes `sendBytes` takes, `play(_:item:)` queues what arrives behind an 80 ms jitter buffer,
  `interrupt()` silences the speaker at once and says how much of the item was heard (`PlaybackPosition`), and `state`,
  `inputLevel` and `outputLevel` are observed. The voice path's echo cancellation and noise suppression on the web (two
  AudioWorklets the build serves as `bloom-audio-stream.js`) and Android (`AudioRecord` from `VOICE_COMMUNICATION`, `AudioTrack`
  for voice, the audio focus and the communication route; the manifest declares `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS`). It
  holds the app's audio session (ADR 0017) and is `interrupted` by a call or another sound. iOS has the API, and answers
  `.unavailable` until its engine is built.
- BloomUI's `Booking` (`import Booking`), ported from the kit's booking family in `.bloom` on Bloom's bases, so the web, Android and
  iOS draw one source. `TripCard`: a stay booked, upcoming or past, as a Card (a 16 corner, 12 in) with its photo (176 by 132 beside
  the text from the `sm` window, the card's width at 3:2 over it below; `orientation` holds either) and its text (a subtle status
  Badge, the place, the host line, the dates), the host's actions under it; with `onPress` the whole card is one press named from
  the place, the dates and the status, its actions their own Buttons.
- `PriceBreakdown(rows:total:totalLabel:)` (`import Booking`): a quote itemised, each `PriceBreakdownRow` its label (a text button
  with `onPressLabel`, a popover with `details`) and its amount (a `discount` in the success colour with a leading minus), 12 apart,
  then a hairline and the total in headline semibold.
- `Icon(.whatsapp.brand)`: a brand's mark of the icon set drawn in its brand colour, as the brand's own logo is: its filled form in the
  colour Bloom's `runtime/icons/glyphs.txt` declares with the glyph (`whatsapp … brand=#25D366`, `telegram … brand=#26A5E4`), the same
  in light and dark, on the web, Android and iOS (it reads as `Icon(.whatsappFill).foreground(Color(hex: "#25D366"))` on every
  backend). A ternary of marks takes each its colour (`Icon(telegram ? .telegram.brand : .whatsapp.brand)`). The app never writes the
  colour. Every other glyph, and a mark without `.brand`, still follows the theme's ink; `.brand` on a glyph with no brand colour or on
  a control's glyph (`.icon(…)`) is B0502.
- BloomUI's `Calendars` picks dates too, ported from the kit's date pickers: `RangeCalendar(selection: $range)` (month panels, 328
  wide with 32 days 12 apart; a span chosen by two presses in either order, its band following the pointer between them and joined
  across the days of a week; `minDate`, `maxDate`, `isUnavailable`, `weekStart`, `months: 2`), `DayCalendar(selection: $day)` (one
  day), and `DateRangePicker(selection: $range)` (an outline Button that opens the calendar in a popover with the quick-select presets
  and two months from `lg`, the pending range's chips and day count, Cancel and Apply). `DateRange`, `calendarRange`,
  `calendarRangeDays`, `dateRangePreset` and the others are their rules.
- BloomUI's `Calendars` (`import Calendars`), ported from the kit's calendar in `.bloom` on Bloom's bases, so the web, Android and
  iOS draw one source: `CalendarView` (a calendar page's header over its month of events, 1300 wide at most), `CalendarViewHeader`
  (a `TopToolbar` in the page: the month as its title, the host's actions, "New event", the month switcher), `CalendarViewMonthSwitcher`
  (the month's chevrons around its title, which opens the month's days in a popover from `sm`) and `CalendarViewMonthGrid` (seven
  weekdays over six weeks of day cards: a hairline lattice below `sm`, cards 8 apart and 94 to 164 tall from it; each day's events as
  subtle Buttons in their tint, the last four under "+N more" past three; a day pulsed for 3 s). `CalendarViewEvent` is an event, and
  `calendarMonthGrid`, `calendarAddMonths` and the other `calendar…` functions the date maths they share.
- BloomUI's `CallUI` (`ui/Sources/CallUI`, docs/call-ui.mdx), ported from the original Bloom's call family: `CallScreen`
  (a voice call on a dark stage: the avatar over a halo that follows the voice heard, the name, the status line with its timer, and
  mute, the loudspeaker and the end as Bloom Buttons), `CallMinimisedPill`, and `CallDock` with `CallDockPill`, which keep a minimised
  call above the bottom toolbar (`BottomBar(…).accessory { CallDockPill() }`), its presses the call's own.
- `@Environment(\.colorScheme)` (SwiftUI's): the scheme a view is drawn in, a `ColorScopeMode`: the nearest `.colorScope(…)` that
  names one (an app's root gives `Appearance`'s choice there; `.colorScope(nil)` keeps the scheme above), else the system's, followed
  as either changes. The web reads the runtime's `$colorScheme()` (a `.colorScope` now gives its scheme to what is inside it, else
  `prefers-color-scheme`), Android `Environment.colorScheme` (the scheme the palette is drawn in), iOS BloomUI's `\.bloomColorScheme`
  (SwiftUI's own `\.colorScheme`, which a scope sets). A view that draws its own colours (a map's light or dark style) picks them by it.
- `DeviceContacts.search(_:limit:)` and `DeviceCalendar.events(from:to:limit:)` in the standard library: the device's address book
  (each contact's name, phone numbers and email addresses, matched by name) and the events of its calendars in a range (a repeating
  event once for each time it happens; title, start, end, all day, location, calendar), each after asking for its permission
  (`Permission.calendar` is new), throwing `.denied` when the person did not allow it and `.unavailable` where the platform has
  none to read (the web). Android reads `ContactsContract` and `CalendarContract.Instances`; iOS the Contacts framework and
  EventKit. An Android app that uses one declares `READ_CONTACTS` or `READ_CALENDAR`, and an iOS app writes
  `NSContactsUsageDescription` or `NSCalendarsFullAccessUsageDescription`, only then. No call log or SMS is read (Play keeps
  them for the default phone and messages apps): a call or a message goes to the system's app with `openURL("tel:…")`,
  `openURL("sms:…")`.
- `Device.current` (`Device.bloom`): what the app runs on, typed and read once, so an app never reads a user agent string itself:
  its `platform` (`.web`, `.android`, `.ios`), its `os` (`OperatingSystem`: `.android`, `.ios`, `.ipados`, `.macos`, `.windows`,
  `.linux`, `.chromeos`, `.other`) and `osVersion`, the device's `model` on Android (`Build.MODEL`, "Pixel 10 Pro") and iOS
  ("iPhone", "iPad"), and on the web the `browser` (`BrowserIdentity`: `family` `.chrome`, `.edge`, `.firefox`, `.safari`,
  `.samsungInternet`, `.opera` or `.other`, and its major `version`), from Client Hints where the browser has them, else its user
  agent string. `OperatingSystem.displayName` and `BrowserFamily.displayName` are their names as people write them ("Chrome on macOS"). An iPad
  asking for desktop pages is iPadOS; macOS and Windows have no version in a browser (both freeze it).
- `FileDrop(onDrop:onPaste:)`: with `onPaste`, a paste into the content (a field in it focused, a composer's) that carries files hands
  them over as a drop does, each a `PickedDocument` (its `blob:` URL, name, size and MIME type), every file and not only pictures, and
  the browser writes none of them into the field; a paste of words alone stays the field's. Without `onPaste` a paste is the field's,
  as before. Android and iOS draw the content as they do: a phone's files come from the pickers, and Compose takes a keyboard's or the
  clipboard's pictures only in `TextFieldState` fields, which Bloom's are not.
- A height relative to the window: `.frame(height: .window(0.75))`, and as `minHeight:` and `maxHeight:` (SwiftUI's
  `containerRelativeFrame(.vertical)` of the window), a `Double` share from 0 to 1. The DOM draws CSS's dynamic viewport height
  (`75dvh`); Compose the window's height in dp (`LengthWindow`, the configuration's, given by the root before the first frame and
  followed as the window changes); SwiftUI the screen's height (`Tokens.Length.window`). A width, or a written share outside 0 to 1,
  is B0502.
- `HapticsPreference`: whether presses vibrate, as the person chose it, kept across launches in a `KeyValueStore`
  (`bloom.haptics`) as `Appearance` keeps the appearance. A settings screen's Haptics row reads `HapticsPreference.shared.enabled`
  (observed) and writes `setEnabled(_:)`, which keeps the choice and applies it to `Haptics.isEnabled` at once; `reset()` forgets
  it. `Haptics.isEnabled` starts from the kept choice (true when there is none), so an app starts with it without naming the
  preference. `Haptics.setEnabled(_:)` stays the moment's switch and keeps nothing.
- `Haptics.isAvailable`: whether presses can vibrate on this platform, from the runtime: true on Android and iOS, false on the
  web and in a test, so a settings screen greys its Haptics row where it cannot (no app-local `hapticsAvailable()`).
- `HTTPClient.uploadFiles(_:_:files:fields:query:cancellation:onProgress:)`: several files as one `multipart/form-data` request, the
  text fields first and then each `HTTPUploadFile` (its file, its part's field name, its file name and type) as its own part, in order, as a form
  with several file parts sends them (`<input multiple>`, an API's `upload-multiple`). Each file is streamed, not held whole, and
  `onProgress` hears the share sent, on the web, Android and iOS. `upload` is unchanged: on the web and Android it is now the same
  request with one file.
- `IllustrationView(art, size:, height:)` draws an illustration in a box of its own, and `illustrationHeight(art, width:)` gives its
  height at its own aspect; `IllustrationView(art, size:)` is the square it always was. `bloom gen illustrations --aspect` writes
  views whose `size` is their width and whose height is the art's aspect (a wordmark), their skeleton that box; without the flag
  the views are the squares they were.
- iOS: the Swift runtime has #2176's calls, as the web and Android do: `HTTPClient.streamBytes` (the head, then the body as bytes
  whatever the status, over URLSession), `HTTPClient.reachable` (any answer, a redirect unfollowed, nothing of the app's sent), and
  Socket.IO's binary attachments (`emit(…, attachments:)` with `socketIOPlaceholder`, `onBinary`, `binaryAck:`, binary events and acks
  read whole once every attachment arrived, Engine.IO's `b`+base64 frames sent as binary WebSocket messages).
- `IsolatedKey(name:)` in the standard library: a non-extractable AES-256-GCM key the platform's key store holds (a `CryptoKey`
  kept in IndexedDB on the web, which `exportKey` refuses; an AndroidKeyStore key; a Keychain key on iOS), with `create()`,
  `importKey(_:)`, `seal(_:context:)`, `open(_:context:)` (`IsolatedKeyError.wrongKey` under another key or context), `exists()`
  and `delete()`. A `@worker extern module` seals with it inside its worker (`@oxy.so/bloom-language/dom/isolated-key`), so what it
  holds at rest (a wasm engine's state) never reaches the page.
- A list row's selection draws on the web, Android and iOS: `ListItem(…).checkable($picked)` puts Bloom's checkbox in the row's
  leading 36 box (the kit's `checked`/`onCheckedChange`). A row with a `.prefix` (a person's avatar) shows the prefix until it is
  checked or the list is `.selecting(true)` (on the web also under a pointer or the keyboard), then the checkbox in its place; a
  checked row takes the selected fill. A press of the row toggles it while the list selects or when the row has no `.onPress`, and
  the row is then the checkbox, named by `.selectionLabel` (else its name); otherwise the press is the row's and the box a control
  of its own. Until now the three were documented but no platform drew them (Kotlin reported them unsupported).
- Local notifications in `Notifications`: `schedule(title:body:data:trigger:)` shows one of the app's own at once (`.now`), at a
  date (`.at`), after a while (`.after`) or every so often (`.every`, a minute at least) and gives its id; `scheduled()` lists those
  still to come (`ScheduledNotification`: id, title, body, data, next date, repeat), and `cancel(_:)` and `cancelAll()` cancel them.
  A tap reaches `onOpen` with its data. Android sets them as the system's alarms, exact where the system lets the app (no
  `SCHEDULE_EXACT_ALARM` asked for; from Android 12 an hour late at most), kept in the app's storage and set again at boot (a
  receiver enabled only while one is scheduled) and when the app starts after a force-stop. The web shows one due now through the
  Notifications API and schedules none for later (`none`); iOS schedules none yet. An app using `Notifications` now declares
  `RECEIVE_BOOT_COMPLETED` and the two receivers on Android; nothing runs until it schedules one.
- `MapView(leadingOverlay:)`: a second view over the map, at its bottom leading corner across from `overlay`, whatever
  `overlayAlignment` says: a provider's mark beside its credit (GoWay draws both on every map). It is a layer of the map's stack
  that takes no press outside its view.
- `MapView` (`stdlib/Bloom/Map.bloom`, [maps](docs/maps.mdx)): a map from any MapLibre style's URL, with markers given as data
  (`MapMarker`), `selectedId`, an `onMarkerPress`, optional clustering (`MapClustering`, `MapCluster`, a press zooms in to it) and
  the app's own marker view (`marker:` gets a `MapMarkerItem` and the press to call); a camera that opens on `camera` or `initial`
  and follows `camera` by value (`MapCamera.center`/`.bounds`), a `MapController` for the app's own presses (`fitBounds`,
  `move(to:zoom:)`, `zoom(by:)`), `onCameraChanged` with the centre, zoom, box on screen, whether it settled and who moved it
  (`MapMoveSource.user`/`.app`), `onPress` with the coordinate, and an `overlay` at `overlayAlignment` for a credit or a mark. The
  web draws it (maplibre-gl, loaded only when a map is drawn), Android too (MapLibre Native, linked into an app that uses it
  only); iOS does not draw it yet (`TODO(ios-map)`).
- The DOM and Android draw `MapPriceMarker` (`.style`, `.size`) and `MapClusterMarker` (`.style`), which were in the spec only.
- `Item(…).leadingView(view)`: a menu row with a view of the app in the glyph's place (a gemie's `AgentAvatar`, a picture), centred in
  its 20 pt box, over `.avatar` and `.icon`, as the kit's `DropdownMenuItem leading={…}` drew one. Bloom's menu on the web, the lens
  menu (the row's picture slot) and the sheet's on Android draw the view; the system menu on iOS draws it as the row's picture, in the
  theme of the menu's place and its own colours.
- `Notifications.onForeground { data in … }` (`Notifications.bloom`): decides whether a push that arrives while the app is in
  front is shown, like Expo's `setNotificationHandler`. Each call gets the push's data before anything is shown. The push is
  shown unless one answers `false`, and every call is asked (one may note the message as announced). A push that arrives while the
  app is not in front is still the system's, and its tap still reaches `onOpen`. On Android, FCM hands a push in front to the
  app's service, which now asks these on the main thread first. The web's service worker shows every push, as before. Without a
  call nothing changes: every push in front is shown.
- BloomUI's `PhoneNumber` (`ui/Sources/PhoneNumber`, docs/phone-number.mdx): a phone number kept as one string, `+<calling code>
  <number>`, split into the country and the number `PhoneInput` holds apart (`PhoneNumber.parse(_:fallbackCountry:)`) and joined
  back (`PhoneNumber.join(country:number:)`, `stored`), with `callingCode(of:)` and `PhoneNumberField(stored:title:fallbackCountry:placeholder:)`,
  `PhoneInput` over the string. Its calling codes are generated from the table `PhoneInput` draws (`country-data.ts`).
  `PhoneCountry` reads the same table: `PhoneCountry.all` (every `PhoneCountry`, its ISO code, English name and calling code), `PhoneCountry.find(_:)`
  and `PhoneCountry.find(name:)` (case aside), and `PhoneCountry.matching(digits:)` (the countries a string of digits starts with the calling
  code of, the longest first).
- `AmbientField` answers a voice: `input` and `output` (0 to 1, `AudioStream.inputLevel` and `outputLevel`) give the louder of the
  two, eased as Gemies' meter is (60 ms up, 200 ms down), which swells each blob by its reach, beats it on a 900 ms pulse,
  brightens it by half again at most and keeps the field drifting while there is a voice, as Gemies' original `AmbientField.tsx`
  and `useAmbientWave` did. At silence nothing changes. Kotlin, SwiftUI and the DOM draw it (the DOM eases the level and runs the
  pulse in CSS: `--bl-ambient-level`, `--bl-ambient-pulse`).
- `AudioStream` says why it ended, once (`stopReason`, `onStopped`, typed `AudioStreamStopReason`): `.requested` for the
  program's own stop or its task leaving, and for a stop nobody asked for `.routeLost` (the microphone or the speaker went away),
  `.interrupted` (a phone call answered over it takes the audio for good) or `.failed` (the audio system failed). The web and
  Android tell it; iOS's engine follows in its own pull request. `setOutputMuted` silences the call's sound while what is queued
  plays on (a barge-in still says how much was heard); `outputLevel` reads 0 while it is muted. The Android gate's bench now
  compiles AudioStream's Kotlin.
- `BottomAccessory.show(id) { view }` and `hide(id)` (BottomAccessory.bloom): a view the app's bottom toolbar keeps above its island on
  every screen, written from anywhere, drawn by whatever bar the app has (NavigationStack's tabs or its own `BottomBar`) on its own
  glass capsule in every mode but `.hidden`, in place of the bar's own `.accessory` while it is up (the one shown last in front), its room
  the page's too. The DOM, Android and iOS draw it. BloomUI's `CallDock.minimise()` shows the call's pill there itself and `restore()`,
  `expand()` and `end()` take it away, so a minimised call rides above the tabs as the person navigates, with no app glue
  (`pillStatusLabels`, `pillLabels` are its words). An app that placed `CallDockPill` itself (Gemies' chat) drops that placement.
- BloomUI's `CallScreen` takes the callee's own look: `avatarView`, their avatar as the app draws it elsewhere (a gemie's face), in
  place of `Avatar`, and `color` (`#rrggbb`), which seeds the stage's roles, its halo and controls. It can mute the call's sound
  (`outputMuted`, `onOutputMutedChange`: a control after the loudspeaker), and a control the call cannot use now stays in its place
  disabled (`muteDisabled`, `speakerDisabled`, `outputMuteDisabled`, `endDisabled`). `CallDock.screenShows()` is whether the
  call's screen is up, so the screen is a full-screen sheet driven by the call's state with no route
  (`.sheet(CallDock.shared.screenShows(), { BottomSheet(CallScreen(…)).sizing(.fullScreen) })`), and `begin`'s `onExpand` is optional.
- `SoundPlayer` (Sound.bloom): a short sound or one that loops (a ringtone, a ringback), from a sound the app packs, by its name
  (`SoundPlayer("voice-connect")`), or an address; `play()`, `stop()`, `isPlaying`, `onEnded`. What it is for (`SoundUse`) says how it
  shares the device's sound, coherent with `AudioStream`'s session: `.effect` plays beside whatever plays and holds nothing, `.callTone`
  comes out where the call's voice does, and `.ringtone` holds the sound while it rings (a video yields, the person's music pauses). The
  web plays an `<audio>` element, Android a `MediaPlayer` with the use's audio attributes, iOS an `AVAudioPlayer` within a call's
  session or in the use's category. `assets/` and `App(resources:)` now pack sounds (`.mp3`, `.m4a`, `.aac`, `.wav`, `.ogg`) beside
  pictures, and `bloom dev web` serves them under their audio types.
- Keyed queries can wait for the network: with `QueryCache.shared.configure(pausesOffline: true)` a read due while the device is
  offline waits instead of failing, its `QueryState`/`PagedQueryState` saying `isPaused` (and not `isFetching`) until the device
  is back online (react-query's `networkMode: 'online'`, `fetchStatus: 'paused'`). On the web and Android (which then follows
  the default network); off by default, `isPaused` is never set without it. For Inbosh's "waiting for a connection" notices.
- `RadioGroup($choice) { Option(…) }` is drawn on Android and iOS, as the DOM draws it: its options 8 apart as rows (the radio mark on
  the label's first line, the description under the label), cards (`.style(.card)`: the label at the start, the mark at the end),
  outlined chips (`.chip`, 32 to 44 tall, the chosen one in the text's ink) or swatches (`.swatch`, discs in each option's `.tint`, the
  chosen one with a white dot); `.size` sets the type; a disabled option or group is at half opacity and chooses nothing. An `Option`
  in a group is the group's row; its `.description` and `.tint` reach Compose. Before, `bloom check --platform android` stopped at
  "the `RadioGroup` node is not supported by this backend yet".
- `Rating(…)` is drawn on Android and iOS, as the DOM draws it: a star (or five, `.style(.stars)`, each filled to its share from the
  line's start), the value in semibold and the count (`(128)`, or `· 128 reviews` with `.countStyle(.reviews)`), 4 apart; `sm` a 14
  star over body 2, `md` a 16 star over body; `.tint`, `.starTint`, `.countTint`, `.emptyTint`, `.starSize`, `.fillValue`,
  `.showsValue`; one name for a screen reader ("Rated 4.9 out of 5, 128 reviews"). Before, `bloom check --platform android` stopped at
  "the `Rating` node is not supported by this backend yet".
- The shell puts the sidebar's menu button on its root screens: `AppShell(menuButton: true, menuLabel:)` gives every root screen of its main
  panel (a top toolbar that shows no Back: the stack's root, a tab's page, a screen with `.navigationBarBackButtonHidden()`) the
  `SidebarMenuButton` first in its row, where a pushed screen has Back, opening `drawerOpen`; a pushed screen, a sheet, a dialog, a section's
  and a media's toolbar have none. It is drawn while the sidebar is a drawer (below `md` under `.reveal`, below `lg` under `.overlay`): a
  `.when` variant, a media query on the web and the window's width on Android. Apps stop placing a menu button by hand. Off by default.
- `.rootToolbarLeading { view }` (the language, the environment): what leads the top toolbar of every root screen drawn inside, each toolbar
  building its own; `none` takes it away within. The DOM provides it as `environmentValues.rootToolbarLeading`, Kotlin as
  `LocalRootToolbarLeading`; on iOS (paused) it is accepted and not drawn yet. An app that draws `AiChatShell` itself puts it on its content.
- `SidebarMenuButton(state:label:onPress:drawer:)`: `state` is optional, `onPress` opens another drawer (a shell's binding), and
  `drawer: .belowLg` (`SidebarDrawerReach`) draws it up to `lg` for an overlay drawer; `SidebarMenuButton(state:label:)` is as before.
- `Locale.localizedString(forCurrencyCode:)`: the name of a currency (an ISO 4217 code, `EUR`) in the locale's language, beside
  `localizedString(forRegionCode:)` and built the same way: `Intl.DisplayNames` (type `currency`) on the web,
  `java.util.Currency.getDisplayName` on Android, Foundation's on iOS. `none` for a code that names no currency, and where the
  engine has no names (the caller shows the code: `Locale.current.localizedString(forCurrencyCode: code) ?? code`).
- BloomUI's `Stepper` (`import Stepper`), ported from the kit's in `.bloom` on Bloom's Button, so the web, Android and iOS draw one
  source: `Stepper(value: $n, minValue:maxValue:step:size:style:valueFormat:label:onRemove:)`, round − and + outline Buttons (32 and
  8 apart `sm`, 36 and 12 `md`) round a tabular value that keeps its width, disabled at their bounds, or a bordered capsule
  (`style: .outline`); the value is the one keyboard stop (the arrows step it, a screen reader's Increase and Decrease adjust it), a
  press that changes it ticks the selection haptic, and with `onRemove` the − at the floor is a Remove button. `StepperRow`: the
  stepper labelled by a title over a description, 16 above and below, with an optional hairline.
- `toast(…)`'s `secondaryAction:` with `onSecondaryAction:` (a second, quieter answer before `action:`, "Ahora no" beside "Buscarlos")
  and `persistent: true` (no timer until a button, a swipe or `toast.dismiss`) on Android (`ui/Toast.kt`, `ToastAnswers`) and iOS
  (`Nodes/Toast.swift`, `BloomToastAnswers`), as on the web: the two answers a row of their own (subtle and neutral, then solid in the
  accent, compact, 8 apart; after the title, or under the description), in the stack the toast host draws. A toast with only `action:`
  is drawn as before.
- BloomUI `ToolbarActions` (`import ToolbarActions`): a top toolbar's commands that fold into More as the room narrows (the kit's
  `ToolbarActions`), by priority and group, with persistent controls before them; `toolbarActionLayout` is its packing. Inbosh's
  conversation toolbar is the first.
- `.onToolbarRoom` on Android: a top toolbar's action is told the width the trailing controls give it (`Modifier.bloomOnToolbarRoom`),
  none outside a toolbar's actions; it was reported as not drawn. BloomUI's `ToolbarActions` folds by it on Android as on the web.
- `ViewSnapshot.render(content, width:, height:)`: a view that is nowhere on screen (a gemie's avatar for its bot's photo) drawn as a
  PNG of `width` × `height` pixels, laid out in a frame of that many points and centred, in the app's theme, once its pictures and
  fonts are in and it has drawn nothing new for a moment (2 s at most). Android composes it in a host at the app's root that takes
  no room and records it without drawing it on screen (`BloomSnapshotHost`, only in an app that uses `MediaRender`); iOS renders it
  with `ImageRenderer` in the theme the root keeps (`bloomSnapshotHost()`); the web mounts it in a frame the page never shows and
  draws it as `ViewSnapshot.image` does. A JPEG of it is `ImageManipulator.manipulate(photo.url, format: .jpeg)` (white where it
  was clear), its bytes `FileBytes.read`.
- `web.headers` (`{ "/sdk/voice-worklets/[...rest]": { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=31536000, immutable" } }`):
  response headers by address, in file-route syntax, for the build's files (`public/` and its own). The Worker and `bloom dev web` add them
  alike to each file served at a matching address with a 2xx or a 304, a more specific address's value of a header over a less specific
  one's; never to a 404 or a page. In place of a Cloudflare `_headers` file. A header the server writes (`Content-Type`, `Set-Cookie`,
  `Location`…) or `web.security` decides is B0811.
- `web.hostRedirects` (`{ "www.gemies.ai": "gemies.ai" }`): a host the app's Worker answers only with a permanent redirect to another
  host, the path and the query kept (301; 308 for a method other than GET and HEAD), before anything else is asked, with the security
  headers under `web.security`. An app drops the hand-written Worker it kept for `www`. A host with a scheme, a port, a path or capitals,
  one that sends to itself and a chain are B0811.
- `web.noindex` (`bloom.json`): the addresses, in file-route syntax, whose page the app keeps out of search results
  (`["/[...rest]"]`: every page but `/`, as a mail client's private screens beside its public home page). The Worker `bloom build web`
  writes answers a page there with `X-Robots-Tag: noindex, follow` (a 404 stays `noindex`; the build's files are untouched) where
  it writes the page's headers; a document origin's answer says its own. A wrong address is B0811. An app that names none is
  served as before.

### Fixed

- Android compiles four things `bloom check --platform android` already passed and kotlinc refused (Homiio#919), each drawn as
  the DOM draws it: a view as a list row's title (`ListItem(Text(t).weight(.bold).lines(1))`, the runtime's new `titleView`), an
  accent tone's `default` tint (`GroupedSectionIcon(g).tint(.default)`, the primary), `date + seconds` / `date - seconds` (a new
  `Date`), and a dialog button's colour chosen by a condition (`color: reject ? "destructive" : "default"`, each branch's spec string).
- `Markdown(source)` draws GFM tables on Android, as the DOM draws them: a header row with a `|` over a delimiter row of as many
  cells (`:--`, `--:`, `:-:` align its column), then rows until a blank line or another block; a short row is filled, a long one cut,
  `\|` is a pipe in a cell, and a cell's spans (strong, code, links) are drawn as a paragraph's. The table has a 1 border at an 8
  corner, its header on the surface fill in semibold, a 1 rule between rows and cells padded 10 by 6; its columns share the width,
  96 at the narrowest, and a wider table scrolls sideways in its own box. Before, Android drew the rows as paragraphs of pipes.
- Android draws `.id(…)` on a view held as a value (a `View` prop, or one a closure gives back and `if let` unwraps:
  `if let drawn = listRow(item) { drawn.id(item.messageId) }`) as Compose's `key(v) { … }` around it, as a node's `.id`. The
  Compose backend reported it as uncovered (`bloom check --platform android` failed) and apps wrapped the value in a stack to key
  it (Inbox#390). The golden `view_value_id` holds the case to kotlinc.
- A label an enum case does not declare (`.ok(out: out)` of `case ok(fields: …)`) is B0207, naming the case's labels. It passed
  `bloom check`, and the value was stored under the wrong label on the web and missing from the case in Kotlin.
- Kotlin: a function that gives back a theme colour (`func fill(_ t: Tone) -> Color { .error }`) is
  `@Composable @ReadOnlyComposable`, as the theme's colour getters are: a view's body calls it, where kotlinc refused the call of a
  composable getter from a plain function.
- Kotlin: a parameter that gives back a view or none (`row: (Item) -> View?`) is a composable lambda giving back the lambda that draws
  the view (or `null`), and a closure passed for it that draws a view hands that lambda back: its closure may call the view's own
  functions, which compose; kotlinc refused them from a plain lambda.
- Web: a `Set` or dictionary field defaulted to an empty `[]` or `[:]` is the declaring file's own default where another module builds
  the struct, not a bare array or object literal (`hidden.has is not a function` on a `Set<String> = []` field).
- The web compiles a list row's `.checkable(_:)` and `.selectionLabel(_:)`: the DOM runtime drew them (#2205) but the DOM emitter
  did not lower them, so an app that wrote them failed `bloom check --platform web` with B0960 ("the DOM renderer does not draw
  `.selectionLabel` yet"). A test now holds every modifier the runtime declares its own to one the emitter lowers.
- `ErrorBoundary` on Android catches what its content's effects throw (`.onAppear`, `effect { }`, `.onChange`), as the DOM's boundary
  takes an effect's, and draws its fallback in the content's place: `.fallback { context in … }` (`context.error`, `context.retry()`,
  `context.retryCount`) or, with none, the DOM's centred title, message and solid retry button, worded by `.title`, `.message` and
  `.retryLabel` (which `bloom check --platform android` refused before); `.onError` is told once per failure, and a retry draws the
  content anew. Its content is a column, as on the DOM (several children were drawn on top of each other). Before, Android drew the
  content and never the fallback, and an effect's throw was logged (`.onAppear`) or ended the app (`.onChange`). Compose cannot catch a
  throw while it composes: that one still ends the app. A `.task`'s throw is the task's, on the DOM as on Android.
- `ErrorBoundary` builds for iOS: a SwiftUI view cannot fail while it draws (Swift's errors are values), so the boundary draws its
  content, takes its modifiers, and a new `.resetKey` draws it anew. Before, the Swift backend refused it, and a screen with one (a
  feed's rows) did not build for iOS.
- `#expect(a == b)` in `bloom test` holds `none` as the language does: a struct built without a defaulted optional field now equals
  one built with `none` there, and a decoded `null` equals `none` (the test runtime's deep equal told an absent key, `undefined` and
  `null` apart). A failure still shows both values.
- A `JSONValue?` held in a local or a parameter, tested against `none` and then read with `?.` (`input != none && input?.object == none`), reads the standard
  library's property, `none` with the value, as `input.object` and `body["input"]?.object` do. The web emitted the TS field
  `.object`, always `undefined`; the Android emission is unchanged.
- Kotlin: a view whose first `.corner` names a side (`.corner(.sm, .leading).corner(.none, .trailing)`) compiles; its corners
  started as `CornerRadii(0.dp)`, and an app's file has no `dp` import.
- Android (Kotlin): a `var` that starts as an `if let` binding in a condition list (`if let v = x, !v.isEmpty { var name = v }`)
  or in an `if let` used as a value takes the binding's type, as one in an `if let` alone already did; Kotlin read the binding's
  declared nullable type and refused it, while `bloom check` passed (Inbox's search folder chip).
- Android: a dictionary write keyed by `??` (`ready[conversation ?? ""] = []`) keeps the key whole, `ready + ((conversation ?: "")
  to …)`: Kotlin's `to` binds tighter than `?:`, and kotlinc refused `conversation ?: ("" to …)`.
- Android: a closure's shorthand parameter called (`starLabel.map { $0(star) } ?? …`) is the lambda's `it`, never `$0`, which
  kotlinc refused.
- The Kotlin backend compiles Orbit's Android app (OxyHQ/Peable#370), whose Kotlin failed with 536 errors:
  - a view's task scope is `bloomScope` (`val bloomScope = rememberBloomScope()`), so a view property named `scope` stays the
    property in a task, an awaiting handler and a press (302 errors);
  - an enum name two modules declare with different cases (oxy's and Orbit's `LinkFormResult`) is the one the file's checker
    resolved, in patterns and constructions, not whichever module was read last;
  - a name one imported module declares `public` and another imported module keeps to itself is imported by its name, so the
    two star imports are not ambiguous to kotlinc;
  - an `inout` of an alias of a dictionary or array holds the mutable collection, as the `var` passed to it;
  - a corner whose radius is a call with commas (`.corner(cornerOf(min(radius, 18.0)))`) is drawn whole;
  - a text's font chosen by a condition (`.font(mono ? "mono" : "body-2")`) is each branch's whole style;
  - the BigInt module's externs read Kotlin's `Regex`, not the language's, when an app loads both.
- Android: the Kotlin the backend writes around an app's code (a `guard`'s else, an `if let` or a `switch` as a value, an
  `inout` argument, a route table) calls Kotlin's own `kotlin.run { … }` and `kotlin.error(…)`, so an app's function named `run`
  (Allo's `run(_ action:)`, a member that takes one closure) or `error` is never called in its place, and no app renames a
  function for Android. A golden (`scope_function_names`) holds members and top-level functions named `run`, `apply`, `also`,
  `with` and `takeIf` to kotlinc; `let` is a Bloom keyword, so no app names one.
- Android (Kotlin): a view passed to `ScrollArea` or `ScrollView` in place of a trailing builder (`ScrollArea(HStack { … })`) is
  its content, as a builder's; it filled the runtime's first parameter (`ScrollArea`'s `axis`) and the Kotlin did not compile. A
  `var` that starts as an `if let`'s binding (`if let v = mailbox { var name = v … }`) takes the binding's type; Kotlin inferred the
  nullable one and refused it. `bloom check` passed both (Inbox's search and Subscriptions).
- Android: a view or struct name two modules declare (an app's `AccountSettings` beside OxyServices' own) is called, in each
  file, with the declaration that file sees: its own module's, else the one module it imports that declares it. A library's
  call with a trailing closure no longer has it land, unnamed, in another parameter of the app's view of that name, which Kotlin
  refused (`Function0<Unit>` where `AccountArchiveOptions` was expected).
- Android: `Text(…).strikethrough()` draws a line through the text (with `.underline()` too when both are written). Compose's `Text`
  took no `strikethrough`, so `bloom check --platform android` reported it undrawn and an earlier price struck through beside a price
  did not build.
- `navigate("/posts/[id]", id: post.id, replace: true)` works on Android and iOS: a press that goes to the place, its `[name]`
  segments filled from the labelled arguments and the rest the query (the runtimes' `routeHref` and `navigateAddress`, ported from
  the DOM's). It passed `bloom check --platform android` and kotlinc stopped at "Unresolved reference 'navigate'".
- A builtin a native backend does not lower is reported by `bloom check --platform android|ios` instead of reaching kotlinc or swiftc:
  `all(…)`, `race(…)` and `catching { … }` on Android, `all(…)`, `race(…)` and `fail(e)` on iOS (each report names what does the same
  work and is drawn). A test reads every way the checker resolves a call from its enum and fails until a new one is classified for
  both backends.
- Sidebar rows and rail indicators keep the whole notification count visible on
  rounded buttons. Native stacks with `.corner(…).clipped(false)` keep their
  rounded fill without masking their contents.
- A standard library file reads a member of its own type whatever another library file's type names its members
  (`part.field` beside Time.bloom's internal `DateFormat.field`): the library's files are one module, whose `internal` names
  are exported for one another, as their offers already said. The sibling's member was offered by its name and refused as
  B0603 (`"./Time.bloom" has no pub item DateFormat$field`).
- The Swift backend writes a `toast(…)`'s options (and `toast.error(…)`'s…) in the order BloomUI's `toast` declares them, as Bloom takes
  them in any: `toast.error(m, action:, onAction:, id:)` no longer fails to compile on iOS.
- The web Worker answers a file the build does not have (its last segment has a dot: `/apple-touch-icon.png`, `/sw.js`) with a plain
  404 that nothing keeps when an image, a script or a fetch asks for it and no route of the app answers the address, as `bloom dev web`
  does: a script tag never gets the app's page, and a one-page app never answers it with a 200. A navigation to it still gets the app's
  not-found page with its 404, a route's dotted address (`/@ana@mastodon.social`) stays a page, and with a document origin the origin
  says what the address is.

## 2.7.0

### Compatibility

- `AgentProgress`, `AgentProgressLoadingText` and `AgentThinking` leave the language's nodes, with the `.textVariant()`
  modifier and the `agentThinkingStyle` and `agentThinkingTone` token sets only they took: no renderer drew them (the DOM
  stopped with B0960, Compose drew nothing). BloomUI's `AgentTurn` module draws them, under the same names.
- The language's `LineChartCard`, `ChartStatTiles`, `TaskList` and `WebSearch` nodes, which no runtime drew (B0960 on the web,
  nothing on Android), are gone from the spec: the names are BloomUI's views (`import ChartCards`, `import AgentLog`).

### Breaking

- `.replacesBottomBar(…)` is removed: a screen says what it asks of the app's bottom toolbar with `.bottomToolbar(mode)` (`.hidden`,
  `.docked`, `.reply(…)`…) or its own bar's options (`.bottomToolbar(view, { tabs: true })` keeps the tabs under it). A screen that
  still writes it no longer compiles. Mention, Gemies and Allo moved first; no app writes it.

### Added

- `AgentAvatar` on Android draws every character the DOM draws: one built from its own parts (`shape`, `eyes`,
  `eyewear`, `accessory`, `eyeSpacing`, or no preset) and any character in `.mood(.sad)` (the head shake, then the
  dejected idle), which drew an empty box. The DOM's live engine is ported to Kotlin (the same composition, the same
  idle, reaction and work clips on the 30 fps grid, the same eye ink; its frames are the DOM's path for path) and drawn
  by the code that draws a preset; an exact preset keeps its baked frames, unchanged. A `.portrait()` composes the
  idle's first frame only, once per look. An app packs the parts' catalogue (`bloom/avatar-parts/catalog.bac`, about
  2 MiB in the APK) only when its sources draw such a character. `AgentAvatar(…).size(162)` takes a number of dp on
  Kotlin, as `Avatar` does.
- `cleartextHosts: ["localhost", "127.0.0.1"]` (`App(…)` and `bloom.json`'s `app`): the hosts an app talks plain `http://` to, a
  server on the device or the person's network (a local model's Ollama). Android permits cleartext for those hosts alone, in the
  network security config the build writes (`res/xml/bloom_network_security.xml`); iOS allows local networking and makes each other
  named host an App Transport Security exception. A host with a scheme, a port or capitals is B0811. An app that names none stays
  `https` only, as before.
- `HTTPClient.streamBytes(method, path, json:/text:, onHead:) { bytes in … }`: a response handed on as it is, whatever its status
  (a local model's stream relayed to the app's server): its status and headers first, then its body as bytes a chunk at a time while
  the request is open, on the web over `fetch`'s stream and on Android over the connection's. A status outside 200–299 streams like
  any other.
- `HTTPClient.reachable(url)`: whether any server answers there at all, what tells "nothing is running" from "a server refuses this
  app" after a request failed. On the web it is a `no-cors` GET, which a browser sends from any origin and resolves once any server
  answered (a request refused by CORS fails exactly like one to a port where nothing listens); elsewhere any status is an answer.
- `SocketIOClient` sends and hears Socket.IO's binary attachments (its binary events and acks), which Gemies' server reads for a
  local model's relay: `emit(name, data, attachments: [bytes])`, `data` holding `socketIOPlaceholder(0)` where a server's socket.io
  reads the first attachment as a `Buffer`, sends the event's frame and each attachment's bytes together (waiting whole for the
  namespace's connection); `onBinary(name) { data, attachments in … }` hears an event with the attachments it carried, once all of
  them have arrived, and `binaryAck:` an answer's. `on` and `ack` hear only what carried none, as before. Bytes are `[Int]`, each 0
  to 255. On the WebSocket each attachment is a binary message; over long-polling, Engine.IO's text form, `b` and its base64
  (`engineIOBinaryFrame`, `engineIOFrameBytes`); `decodeSocketIOFrame` reads a binary frame's `attachments` and
  `encodeSocketIOEvent(…, attachments:)` writes one.
- `.toastHost()`: a view hosts the toasts raised while it is in front, one pattern on the web, Android and iOS. A thread declares it on the
  screen that holds its composer and a vote's "Thanks for your feedback!" stands above the composer, riding the keyboard with it; a sheet
  declares it on its content and its toasts are drawn in the sheet (on Android a sheet is a window of its own, over the app root's stack).
  Of the hosts in front, the one that came in front last draws; with none the app's root does, as before. The host lays the stack out in
  its own flow (its foot 16 above the bottom toolbar, else `max(inset + 8, 16)` above its foot, the old kit's geometry): a box of no height
  in the bar on the web, `BloomToastHost`'s layout over the room the screen's chrome claims on Android, `.bloomHostsToasts()` over the
  screen bar on SwiftUI. Exactly one host or the root draws at a time, so a toast is never drawn twice. An app that declares no host sees
  what it saw before.
- `@worker extern module "./engine" { … }`: a binding module's package runs in a worker of its own on the web, so what it holds (a
  wasm engine's memory, the keys it opens) never reaches the page's thread ([a module in a worker](../docs/bloom-toolchain.mdx#a-module-in-a-worker)).
  Each function is `async throws` and crosses by structured clone; the worker starts at the first call and serves every call of the
  page. `bloom build web` bundles it on its own as `worker-<hash>.js`, `bloom dev web` serves it from memory and `bloom test` runs it
  in a Bun worker. Misuse (`@worker` elsewhere, a function that is not `async throws`, a constant) is B0825.

### Fixed

- Android: a `Dialog`'s `.message(text)` draws, as on the web and SwiftUI: the muted line (16 on 22) under the title, which sits 4
  above it, and 16 above the content; a `none` or empty message draws no line. It was a problem ("`.message` on a `Dialog` is not
  supported"), so an app that says it did not compile for Android.
- Android: a selection that may be empty, `Picker(Binding(get: selected, set: { code in onSelect(code) }))` with `selected` a
  `String?`, compiles: the checker types its setter's value as the chosen `String` (SwiftUI's optional selection), and Kotlin read
  the two lambdas as one `Binding<String?>` and refused the setter's call (a type mismatch). The runtime's `optionalBinding` is that
  binding, its setter handed only a chosen value; `Picker($country)` over a `String?` state and a binding that is never `none` are as
  they were.
- `Notifications.setBadge(_:)` on Android and iOS: iOS puts the number on the app's icon (`UNUserNotificationCenter.setBadgeCount`),
  and Android puts the count on the app's notifications in the shade (`Notification.number`, posted again without sound), which the
  launcher draws through their channel's badge as a dot or a number; a notification the app shows while in front takes the server's
  count (FCM's `notification_count`). No launcher's private broadcast (`ShortcutBadger`): Android has no badge without a notification,
  and it goes only with them. Before, both did nothing.

## 2.6.0

### Added

- BloomUI's `AgentCreator` (`import AgentCreator`), the agent editor ported from the kit's, in `.bloom` on Bloom's bases, so the web,
  Android and iOS draw one source: the top toolbar with the look's undo and redo, the stage (the 162 live avatar inside an orbit of
  twelve 34 eye chips 116 from its centre, turning by itself at 3° a second and by a drag; the wheel of 28 body silhouettes, 56 on a
  circle of 210, that a press, a drag, the arrows, Home and End turn), the colour row (nine glossy swatches and the custom HSV picker,
  writing the account's colour lifted to the avatar skin floor), the eyewear and accessory pickers, the details card (Name, Label,
  Description) with a host's own `rows`, a host's `sections` and the speech preferences. `AgentCreatorField` and
  `AgentCreatorSection` are its row and card for a host's own; `AgentLook`, `agentParts`, `withPart` and `AgentLookHistory` its rules.
- BloomUI's `SelectedAgentPreview` (`import AgentTeam`): the agents chosen for a group as one picture (one 80, a trio of 62s or a ring
  of 48s in 160 by 112), each arriving over 300 ms.
- The standard library's `AvatarPaint`: `avatarAccountPaint(color)` and `avatarSkinColor(hex)`, the paint `AgentAvatar` draws an
  account's colour in, on the web, Android and iOS.
- `Icon(.arrowGoForward)`: redo, beside `arrowGoBack`.
- `Browser.openAuthSession(_ url:, returningTo:)`: a provider's sign-in (an OAuth consent, a connector's account) in the platform's
  sign-in browser, a Custom Tab on Android, `ASWebAuthenticationSession` on iOS and a popup on the web, answering the address the
  provider sends the person back to (`URL?`, none when they close it) to the screen that asked (Expo's `openAuthSessionAsync`). The
  return is never opened as a deep link, so no screen is pushed and the app stays where it was (Gemies' reconnect from Settings came
  back to the connectors store). An address is the session's when it has `returningTo`'s scheme and place, whatever its query.
- `Video(…).audioLanguage(_ language: String?)`: the language the reader hears by default (BCP 47; an app passes its UI language) on an
  HLS stream with more than one audio rendition (`EXT-X-MEDIA:TYPE=AUDIO`). The stream plays the language the reader chose last on this
  device if it still has it, else the rendition whose language matches this one (its full tag, then its primary subtag, in any case), else
  its own default rendition. Web, Android and iOS.
- The player's settings menu has an Audio submenu next to Captions on the web, Android (phone, tablet and TV) and iOS: one row per audio
  rendition of the stream, named as its playlist names it (else its language), shown only where the stream has two or more. Choosing one
  switches the audio without restarting playback or losing the position, with Auto quality and with a chosen rendition, and is kept on this
  device by language (never by position): localStorage on the web (the player works with storage blocked), the app's preferences on Android,
  `UserDefaults` on iOS. A stream with one audio track looks and plays exactly as before; side-loaded captions are untouched.
- Web Push on the web: an app whose `bloom.json` `config` names its server's VAPID public key (`"vapidPublicKey"`) gets Bloom's
  service worker, written by `bloom build web` and `bloom dev web` as `sw.js` at the base. It shows each push, opens or
  focuses the app at a tapped notification's `data.path` and hands its data to `Notifications.onOpen`, and resubscribes when the
  browser replaces a subscription (`onPushTokenChange`). It replaces any earlier worker of its scope at once and deletes every
  cache of the origin; it keeps no cache and answers no request, so it never serves an app shell. `Notifications.pushToken()` is
  the browser's subscription there once the person allowed notifications. An app without the key gets no worker, as before.
- `PushToken.address` (`PushAddress`): the token by service, `.fcm(token:)` on Android, `.apns(token:)` on iOS and
  `.webPush(WebPushSubscription)` (endpoint, `p256dh`, `auth`) on the web.

### Deprecated

- `PushToken.value`, the token as one string (on the web the subscription's JSON): read `PushToken.address`. It keeps working;
  a read of it warns (B0951).

### Fixed

- On the web (and in Bloom IR), `catch let e as T` of a struct or class catches only a `T`, as Swift's does and as Android
  and iOS already did: a struct is tested by its fields, a Bloom or TS class with `instanceof`, and any other error goes on
  to the next catch, or out of the `do`. It caught every error as a `T`, and skipped the catches after it (Allo's
  `catch let failure as MlsEngineError` then `as AlloStepError`, Gemies' `as TranscriptionFailure`).
- `@available(*, deprecated)` and `@available(*, unavailable)` on a struct's stored property were ignored: a read of the property
  outside the struct's own body is now B0951 (B0952), in its module and in the modules that import it.
- Kotlin: `.blur(radius)` beside `.corner(…)` keeps its radius (`bloomBlur(0.5)`): the corner was merged into it as into the island
  `.blur()`'s material, and the Kotlin did not compile ("Argument already passed for this parameter").
- Kotlin: a class's method overloaded by its labels, called from another of its methods without `self.` (`catchUp(from: a, to: b)`
  beside `catchUp()`), names the overload the checker picked (`catchUp_0_from_to`), as the `self.` call does. It was emitted
  under its written name, which no Kotlin member has ("Unresolved reference").
- Android and iOS read a route's query value under the name its pattern gives it (`@route("/login?screen=:startsAt")`, a file route's
  `@query("screen") let startsAt: String?`): a deep link or `push(href:)` to `/login?screen=signup` opens `login(startsAt: "signup")`.
  Kotlin's route table read `query["startsAt"]`, so the value was always none, and iOS took `?screen=:startsAt` for part of the path.

## 2.5.0

### Changed

- Bloom's own words (`runtime/assets/strings.json`, registered under `bloom.` in every language an app ships) grow from 22 to 50, and
  the web, Android and SwiftUI runtimes and BloomUI's sidebar read them, so a text field's reveal and clear buttons, a search's
  name, a toast's close and the sidebar's names are in the app's language rather than English (see the language's changelog).

## 2.4.0

### Added

- `bloom.json` takes `config`, an app's build configuration (ADR 0012): values by name, the same in every build or one per build (`"api": { "debug": "http://localhost:4140", "release": "https://api.example.com" }`), read as `BuildConfig.api` after `import BuildConfig`. The toolchain writes the module `BuildConfig` (`.bloom/config/BuildConfig/`) with the per-build values under `#if DEBUG`, so the web, Android and iOS each compile their build's value and `bloom check` checks both. A build without its value, two builds of different types, a name that is no constant or a library's `config` is B0818. An app without `config` builds as before.
- `@Environment(\.scrollTo)`: the sibling of `\.scrollToTop`, a `(String) -> Bool`. `scrollTo(id)` takes the list of the screen the view
  is in that holds the row `id` (a `VirtualList` row, by its `.itemKey`, else its `Identifiable` item's `id`) to that row, at the top of the
  list's view, animated (at once under Reduce Motion, Android's animations off or `prefers-reduced-motion`), whether the row is drawn yet or
  not: a long list's far row, a conversation laid out from its end (`.defaultScrollAnchor(.bottom)`). It answers whether a list holds the
  row now; `false` (an id no row has, rows not arrived yet): nothing moves and nothing is kept, so a view opening at a row that loads later
  asks again when its rows change. One request on every platform: the web's `Navigator.scrollTo(id)` (`scrollToAction()`), Android's
  `TabScrollTargets.toRow(id)` (`Environment.scrollTo`), iOS's `BloomScrollTargets.toRow(id)` (`\.bloomScrollTo`), on every screen of a
  stack (a tab's page, a pushed screen, a stack's root). Nothing an app already draws changes: on Android a pushed screen or a stack's root
  now has targets for `\.scrollTo` alone, and `\.scrollToTop` still does nothing there.

### Fixed

- On Android, buttons and their labels follow the scroll view through the edge
  stretch and its rebound. Toolbars and fixed insets stay outside that motion.
- On the web, a `switch` on an observable property keeps the focused field mounted while
  typing in the same case and updates the view when the case changes.

## 2.3.1

### Fixed

- An app with `bloom.json` now resolves the modules of packages installed in its own `node_modules` using each package's manifest. Components such as `Sidebar` can use declarations from their sibling files when the app installs Bloom with Bun.
- On Windows the web bundler now resolves the DOM navigator and the app's baked palette when Bun reports paths with backslashes.

## 2.3.0

### Breaking

- iOS: `bloomReplacesBottomBar` and `BloomReplacesBottomBarKey` are removed. A screen's own `.bottomToolbar(view, options)` always
  takes the tabs' place, and `{ tabs: true }` keeps the tabs under it (`bloomScreenBottomToolbar(…, tabs:)`).
- BloomSocial's stories viewer: `onReply` is `(user, item, words) async -> Bool`, whether the reply went. One that did not keeps its
  words in the field, marked "Not sent" with a retry (the story holds still meanwhile), instead of clearing them and losing the reply.
- The viewer's heart is the item's `liked` as the app has it now (`storyItemLiked`), no longer a press the viewer kept: the app marks
  it at once through a `Mutation`'s optimistic edit, and the `Mutation`'s rollback puts it back when the server refuses (a failed like
  showed as liked). `storyLiked(_:_:)` is gone.

### Added

- `.accessibilityAction("Refresh") { … }` (SwiftUI's `accessibilityAction(named:)`): an action a screen reader offers by its
  name beside the view's press, for what a gesture does that a screen reader cannot (a double tap). Each one of a chain is one
  more, in its order, and a name that changes is followed. iOS lists them in VoiceOver's actions rotor; Android in TalkBack's
  actions menu (`bloomAccessibilityActions`, one list of custom actions for the chain); ARIA has no named actions, so the web
  says the names after the view's `.hint` in its `aria-description`.
- Navigation stacks accept related destinations. Bloom chooses a panel below the main content, a sheet on compact screens, or a replacement when height is limited.
- BloomUI includes a full-bleed `ParallaxCarousel` with a shared position for manual controls and optional timed rotation. Separate islands are available for button groups.
- The published compiler includes BloomUI and BloomSocial for Bun installations. The same distribution supplies the command-line tools and both app runtimes.
- `AiChatShell`'s option `plain` (a flat shell's page in the window's own colour) on Android and iOS, as BloomUI's flat `AppShell` passes it.
- `permissions: [.approximateLocation]` (`"approximateLocation"` in `bloom.json`): the approximate location alone. An Android
  app that reads `Geolocation` declares only `ACCESS_COARSE_LOCATION` (and asks only for what its manifest declares); an iOS app
  gets `NSLocationDefaultAccuracyReduced`, and every iOS app that reads the location now gets its
  `NSLocationWhenInUseUsageDescription`. `.location` stays the precise and the approximate one; asked with both, `.location` wins.
- `bloom check` warns (B0532) on `Avatar(url)` with no options: with no picture it can show no letter, so the same person drew two
  fallbacks where one call passed the name and another did not. Give a person's avatar `{ name: … }`; a cover that is not a person
  (a feed's, a list's) is an `Image`. A warning, so no app's build fails on it.
- iOS: the bottom toolbar's modes ([toolbar contract](../docs/toolbar-contract.md) §10). `.bottomToolbar(mode)` asks the stack's one
  toolbar for `.tabs`, `.docked`, `.search(…)`, `.reply(…)` or `.hidden` (`.bloomBottomToolbar`), and the toolbar morphs its one
  island between them: width, height and corners on the bar's motion (250 ms, at once under Reduce Motion), the content
  crossfading, on iOS 26 the system's glass morph (`GlassEffectContainer`, `glassEffectID`) and matched geometry before. One
  companion button beside the island: search or the FAB beside the tabs (`NavigationStack(action:)`), × in search, Send in a reply
  while there are words. The reply is Threads' pill (48 high, 8 in, 22 up, the avatar at rest, its actions and Expand; focused it
  rides 12 above the keyboard over a page that does not reflow; up to 4 lines with corners of 24). The page ends where the toolbar
  starts and follows its fold (under `.docked` the tabs never fold, so a reel's page keeps the room above them), and `\.bloomBottomToolbarInset` gives the live room.
  A full-screen cover, `Gallery`, a full-screen `BottomSheet` and a video in full screen hide the toolbar while they are up.
- `.bottomToolbar(mode)` takes the standard library's `BottomToolbarMode` (`.tabs`, `.docked`, `.hidden`, `.search(…)`,
  `.reply(…)` and its builders, `docs/toolbar-contract.md` §10), its member written alone (`.bottomToolbar(.reply(…).onSubmit { … })`).
  A screen's own bar (`.bottomToolbar(view, options)`) takes the tabs' place, and `{ tabs: true }` (a Bool, or any Bool value) keeps
  the tabs under it.
- `BottomToolbarMode.onClose { }`: what search's close (×) does in place of Bloom's (the stored `close`). With it, × runs the
  screen's own and the screen decides what comes next (it usually sets its mode back to `.tabs`); without it, × clears the words through
  `onText("")` and gives the mode under the search back until the screen asks again, as before. The web, Android and SwiftUI.
- `CommonString.expand` (`String.common(.expand)`, `bloom.expand` in every language Bloom ships): the reply composer's Expand.
- SwiftUI: the bottom toolbar's Close, Send, Expand and its search's name say Bloom's words (`String.common`) in the reader's
  language; they were English literals.
- `Button(…).popOnActivate()`: a toggle's glyph pops as a press turns `.selected` (`.pressed`) on, the like's pop an engagement
  `Action` already plays (it dips, swells past full size and settles while a ring of its colour bursts outward, on the `pop`
  motion), on the web (CSS, `.bl-button-pop`), Android (Compose) and iOS (SwiftUI). Never when the state arrives on with no press
  (a liked story as it first renders, a refetch), never under reduced motion, and a toggle turned off while it plays (an unlike, or
  a write the server refused and rolled back) is at rest. A Button that does not chain it is unchanged.
- BloomUI: `Carousel(ids:index:step:item:)`, the item in front in the middle and its neighbours peeking in dimmed at the sides, every item
  sliding to its new place on `restack` when the one in front changes; it goes round. Apps write no offsets of their own (a TV
  screensaver's photos).
- Android: an `.offset(x:y:)` under an `.animation(timing, value)` moves to its new place on the timing, as the DOM transitions its
  `translate`: `bloomMotion` carries the view's offset with its opacity, in its one layer, instead of the build stopping on it.
- BloomUI's `Carousel(…, style: .drum, autoplay: 3200.0)`: one full-bleed picture at a time turning to the next on a drum (it shrinks
  into a rounded card and holds, slides left in depth while the next rides in card-sized, and the next grows back), by itself every
  `autoplay` milliseconds while it is on screen, holding still with the system's motion reduced; dots on the picture follow the one in
  front. Its poses are `drumPose(_:_:)` with `drumNext`, `drumWait`, `drumBeat` and `drumMoves`, unit-tested as the carousel's slots
  are. A sign-in panel's photos.
- A view's `.scale` and its corners move under an `.animation(timing, value)` on every backend: the DOM transitions `border-radius`
  with the box, and Android's `bloomMotion` draws the scale and a one-radius `.corner` (as its clip shape) in its one layer instead
  of stopping the build on a `.scale` under a timing.
- `bloom dev web --release` selects the app's release branches and keeps hot reload, diagnostics and the inspector running across edits and package rebuilds.
- `--device-port` supports previews forwarded to a phone on a different localhost port without opening a LAN listener.
- The web compiler now emits the screen’s `.expandedPanel` declaration for BloomUI's shell and Deck. Android and iOS accept the same declaration and keep their existing layout.
- `.floatingContentAnchor()`: a view says it is top chrome for the floating view of the `VirtualList` its row is in (`.floatingContent`, an
  "N new posts" pill). While that row is on screen the pill hangs from its foot, never over it; once it has scrolled up under the row the
  list pins (`.stickyIndices`) the pill is under that row's foot as before. Mention's "What's new?" composer under Home's tabs says it. The
  web places it in CSS (anchor positioning and a line sticky at the toolbar's foot, nothing measured by a script), Android from the lazy
  list's layout and iOS from the view's frame, one rule on the three (`floatingLineTop`, `bloomFloatingLineTop`). A list with no such view
  is drawn as before.
- `.focusScrollAnchor(.third | .center | .bottom)` on a vertical `ScrollView` or `ScrollArea`: where that scroll holds the view the
  D-pad's focus is on while keys drive the app (`docs/tv.mdx` §2). `.third` is every page's pivot (`spec.tv.focusPivot`), `.center`
  the middle, `.bottom` the view's foot at the scroll's foot with the overscan's share (5 %) left below it, so a profile's head scrolls
  away with its grid (Instagram TV's). Android sets that scroll's `BringIntoViewSpec` (rows and scrolls inside keep theirs); the web
  scrolls a key's focus to the same edge (`scrollIntoView`, its room in CSS's `scroll-margin-block`); iOS and tvOS take the system's focus scrolling.
- `.environment(headingElements, true)`: on the web, a `Text` with `.headingLevel(n)` under it has its words in the page's own
  `<h1>` to `<h6>` as well (drawing nothing, announced once), so the document has the outline a search engine reads. Off by
  default: without it a heading is its role alone, as before.
- iOS: `.basis(length)` (BloomUI's `bloomBasis`: a stack child's length before the room left is shared, over a flex's own basis), as the web and Android have it; oxy's account dialog stopped Gemies' iOS build on it.
- iOS: `WebContent` in BloomUI, a `WKWebView` with Android's rules: the page's origin and the allowed ones only (another opens in the browser), the `{"bloom":"connect"}` port after each load while the app listens, messages from allowed origins only, the app's messages at the page's origin once it has loaded, `autoplay` and `pictureInPicture` permissions.
- iOS: `QRCode.encode(text)` is no longer cast to `JSONValue` (the cast is a JSON codec's only), so `if let code = QRCode.encode(…)` compiles.
- iOS draws `Collapsible(open) { … }` as the web and Android do: it opens and shuts by its height (its content's height times how
  far it is open, a `Layout`), so what is under it follows in flow, while its content fades over the same timing (the kit's 300 ms
  ease-in-out, or `.revealMotion`); shut it takes no room and VoiceOver and touches skip it; `.revealsOnAppear()` and
  `.keepsMounted(false)` as elsewhere. Under Reduce Motion it opens and shuts at once.
- iOS: `QRCodeView`'s `style: .dots` and `fill:`, as QRCode.bloom draws them (round dots and rounded finders in the theme's text colour on `fill`, a quiet zone of one module); the standard library's iOS probe stopped on them.
- `Video(…).hoverPreview(delay)`: a card's preview on the web. Once a pointer has rested on it for `delay` ms it plays, muted and at its
  HLS playlist's lightest rendition, and leaving stops it and takes it back to its start (its decoder and download let go). Nothing of it
  is drawn until its first frame is on screen, so the picture under it stays until the video moves. The stylesheet leaves it out for a
  device that cannot hover, reduced motion and reduced data; a finger and Save-Data never start it; the pool's one decoder keeps one
  preview playing at a time. Kept on Android and iOS.
- BloomUI `MediaCard` previews on the web too: a pointer resting on its picture plays its `previewURL` over it (`hoverPreview`), as a TV's
  focus does, so every media tile previews through the one card.
- BloomUI `MediaCard(label:onPress:previewURL:previewPoster:)`: `previewURL` is the video's address, and the card draws it over the
  picture itself (muted, looping, cut to the picture); `previewPoster` is what a TV shows until its first frame. `preview:` (a view) is
  deprecated: it still plays in the picture's place on a TV until its callers (Mention's TV shelves) pass `previewURL` and its poster.
- BloomUI `MediaHero(focus:shown:picture:settle:) { words }`: a media page's billboard whose picture follows the title the viewer
  settles on (the focus resting `MEDIA_HERO_SETTLE` ms), crossfading on the `fade` motion, and which writes the title it shows to
  `shown` for the caller's words.
- BloomUI's `MediaStrip`, `mediaStripWidth` and `mediaSingleMaxWidth` ([MediaParts](../docs/media-parts.mdx)): a post's media row,
  one height model for every app (Threads' attachments row): a strip's items share its height (240), each as wide as its shape
  (cropped to 4:3), the first at the text's column; one item alone across the column up to 450 tall.
- A package's `assets/` pictures are packed by every app that depends on it by `path:`, after the app's own, on the web (the build
  and `bloom dev web`), Android and iOS: a library's view can draw a picture it ships (`Image("oxy-sign-in-1")`), as its strings
  already are. The first of a name is the one: the app's over a package's, a nearer package's over a farther one's.
- BloomSocial's `PostParts` ([docs](../docs/post-parts.mdx)): a post row's thread line as Threads draws it, in pure flow. `ThreadHead`
  (the avatar's column, the 2-wide line in the border's colour from under the avatar to the row's foot while the thread goes on,
  and a nested reply's elbow), `ThreadBlock` (a block in the text's column with the line beside it) and `ThreadBleed` (a block
  that places itself, a media strip beside the line or across the row), over `ThreadMetrics`; every part a row whose line column
  stretches with it, on the web, Android and SwiftUI.
- BloomSocial's `Poll`: a post's poll as Threads draws it: 44-tall rows pressed whole to vote, then filled to their shares (Bloom's
  `Meter`), the leaders in the primary's subtle tone, the reader's choice checked, a muted line under them.
- `@Environment(\.accessibilityReduceMotion)` (SwiftUI's): whether the person asked the system for less motion, on the web (the
  page's `prefers-reduced-motion: reduce`, followed as it changes: the runtime's `$reduceMotion()`), Android (the system's
  animations off) and iOS (Reduce Motion). A view that moves on its own (a carousel's autoplay) holds still for it.
- `.rotation3DEffect(.degrees(a), axis: (x: 0, y: 1, z: 0), anchor: .leading, perspective: 850)` (SwiftUI's): a view turned in
  depth about its anchor, its layout the unturned one's, on the web, Android and iOS. `perspective` is the eye's distance from the
  view in points (CSS's `perspective()`; none is a flat turn), and a positive turn about `y` takes the trailing edge away from the
  eye everywhere. It composes with `.offset` (the turn is inside it), `.scale` and `.rotation` and plays under `.animation`: the
  web writes `perspective()` and `rotate3d()` into the view's `transform` after its offset; Android turns the draw layer about the
  one axis written (`bloomRotation3D`, the camera `perspective × density / 72` inches away), or `bloomMotion`'s layer under a
  timing; iOS projects it as CSS does (`Turn3DEffect`, a `GeometryEffect` animatable in its angle).
- `.onScreenFocus(initial: false) { }`: a screen that became visible again. The body runs each time the screen is in front
  again (popped back to, its tab chosen again, the app or the page back in front while it is the screen shown), never at its
  first appearance (its own `.task` reads what it shows then), and never while it is covered, in a tab not shown or in the
  background. A store that is no keyed query reads its own again there, declared once on the screen:
  `.onScreenFocus(initial: false) { Task { await inbox.reload() } }`. The web runs it over the stack's `screenActive` and the
  page's visibility, Android over `ScreenFocusEffect(initial = false)` (the screen in front and the app resumed), iOS over
  `onScreenFocus(initial:)` (the view on screen and the scene active).
- Keyed queries take `refetchOnScreenFocus` (`@Query(key:)`, `@PagedQuery`, `useKeyedQuery` and their `observe…` forms,
  default `false`): the screen the view is drawn in, in front again, reads a stale value again, as `refetchOnFocus` does for the
  app; a fresh value, a disabled key, a read in flight and an offline device read nothing. A paged key reads every page it holds
  again. A read with no view has no screen on Android.
- `@Environment(\.scrollToTop)`: `scrollToTop()` takes the screen the view is in back to its very top, animated, its header and the
  tabs in it above the first row back in sight (a scroll position request stops under the header), and does nothing at the top. It is
  the one request the tab pressed again makes before its reselect: the web's `Navigator.scrollToTop()`, Android's
  `TabScrollTargets.toTop()` (the page's list is now the first in sight, so a tab `TabContent` keeps out of sight is not scrolled in
  place of the one shown), iOS's `BloomScrollTargets.toTop()`. iOS now answers the tab pressed again as the web and Android do (it
  pops what was pushed on its page, else goes to the top, else runs `.onReselect`), and its status-bar tap is the system's own, to
  the same top.
- The document origin's `interfaceLang` (`{ document, head, body, noscript, lang, interfaceLang }`): the language the reader asked the
  page's interface for, an explicit choice such as `?hl=es`, which is not the content's `lang`. The Worker marks it on the root
  (`data-bloom-ui-lang`); the page's head asks for that language's strings first (before the last choice and the device's), and the
  runtime starts with it as `Locale.current`, so the first frame is drawn in it, dates and numbers included. `Browser.interfaceLanguage`
  reads it. A page whose origin names none starts as before.
- `Browser.servedLanguage`, `Browser.remembersSignedIn` and `Browser.removeServedFrame()`: what a screen needs to draw, for a
  signed-out reader, what the document origin's first frame says (its language, whether to hold it back while the session is
  read, and the hidden frame taken out once the app has its own).
- BloomSocial's `StoryLinkViewer(content:user:itemId:…)`: a story opened by its address (an app's `/stories/<id>`), the same viewer in
  the same presentation, open at that story among its person's others, over the page the app puts under it. `StoryViewer(startItem:)`
  and `storyStart(_:userID:itemID:)` open at one item.
- `Text(…).textBoxTrim(.cap)`: the text's box from its capitals' top to its alphabetic baseline (CSS's `text-box: trim-both cap
  alphabetic`), so the padding round a one-line label (a badge, a pill) spaces its glyphs evenly. The web sets `text-box` (a
  browser without it keeps the line's box); Android places the laid-out text so its first baseline is the face's cap height below
  the box's top and ends the box at its last baseline, whatever the line height and the font padding; SwiftUI does the same with
  the font's `capHeight` and the text's baselines.
- Android TV: a `Menu`'s control is its trigger's Button, the one focus stop that opens it and wears the Button's focus look; the box
  around it no longer takes the focus first, unmarked.
- Android TV: the TV player's actions row has Audio when the stream has two or more audio tracks (their languages, from media3), a menu
  that chooses one; `.labels({ audio })` names it (also accepted on the web and iOS, which draw no Audio menu yet).
- The TV player moves as a TV app's for short and long videos ([TV](docs/tv.mdx) §4, its key map in one table). The focused picture is
  the scrubber (its line thickens and its knob shows) and left and right seek ±5 s; playing, up and down still page. The chrome fades in on
  the `enter` motion and away on `recede` 4.5 s after the last key. At its end a video plays once more, then the next one comes. A picture
  that leaves room around it (a tall clip) has `Corner.sm` corners.
- `VideoNowPlaying(from:text:age:)`: the row it plays from, drawn at the chrome's top, and the caption's whole text and age, which the
  caption opens into when the D-pad focuses it (up and down scroll it, then reach the author and the scrubber).
- `.playerAuthorCard { … }`: the card the chrome's author opens with the centre, at the top's leading corner on the surface; Back closes
  it, the focus back on the author. Android's TV player draws it; the web and iOS keep it.
- The motion token `recede` (1000 ms, inOutQuad): a TV player's chrome fading away once the keys stop.
- On a TV a pushed screen fades in on `fade` and out on `dismiss` over the screen under it instead of sliding from the side.
- The TV player moves as a TV app's for short and long videos ([TV](docs/tv.mdx) §4). Playing, down and up are `.onNextVideo` and
  `.onPreviousVideo`, a vertical pager: the next source slides in from below, the previous from above. Paused, the chrome rises over the
  app's shelf, a play glyph sits in the middle, up goes to the app's actions (the first focused; left and right along them) and down to
  the shelf. Back closes the actions or the shelf, then the chrome, then leaves.
- `VideoAction(label:icon:count:on:)`: an action's count beside its glyph and its state as the Button's selected paint (a like's count
  and whether it is liked), on Android's TV chrome and the web's bar.
- `.playerShelf { … }`: the app's views a paused TV player shows under its chrome (a row of other videos); Android's TV player draws it,
  the web and iOS keep it.
- The DOM `UserHoverCard`'s `cover` option takes the app's own view as well as an address: the view fills the banner band, as a picture does
  (a banner per colour scheme, drawn as the profile's header draws it). An address, `""` and none are as they were.
- `.skipRanges([VideoSkipRange(start:end:label:)])`: the stretches of a video its controls offer to skip (a film's opening titles: Skip
  intro). While the playhead is inside one, a glass Button with its label stands at the picture's bottom trailing corner, with the controls
  shown or not (over them when they are), and a press seeks to its end; on a TV it takes the focus from the picture as it appears, so the
  D-pad's centre skips, and gives it back as it goes. The web and Android (the phone's player, full screen and the TV's); kept on iOS.

### Changed

- An `Avatar` with no picture and no name draws Bloom's person glyph (`GlyphPerson`, 0.6 of the disc, in the muted ink) on Android
  and iOS too, as on the web: Android drew a blue 3D person picture of its own (gone from the runtime, with its embedded JPEG) and
  iOS an empty disc. A blank name is no name on Android (the glyph, not a `?` disc) and iOS (its first letter after the spaces).
- `Chip(…).size(.sm)` is the small chip: the Button's `xs` (24 tall), its label 12 on a 16 line at medium and a glyph at 14, on the
  web, Android and iOS (it was the compact chip, 28 tall at 14).
- CI compiles every standard library view on Android (the UI bench of `compile-apps.sh`, required) and on iOS (the NativeBench of
  `ios-apps.yml`, reported while iOS work is paused), from one probe, `compiler/crates/native/scripts/StdViews.bloom`; and the Android job compiles Mention's Android
  app against the change (`scripts/check-apps-against-bloom.sh` with `ANDROID_KOTLIN_APPS`), since `bloom check` runs no kotlinc.
- `.focusScrollAnchor(.bottom)` is the least scroll, Instagram TV's: a focused view going out at the foot comes up to the foot's room,
  one going out at the top comes down to the top's, and one in view moves nothing (going up a profile's grid no longer scrolls each
  row to the bottom). The web's is `scrollIntoView({ block: 'nearest' })` with the same room at either edge.
- `FollowButton` is `solid` in the `action` tone by default, on the web, Android and iOS: the one glass base tinted with the theme's
  tertiary, its label the tertiary's own ink (`onTertiary`), as Follow was in Oxy's apps; it was the accent's soft tint. Following stays
  the neutral glass.
- Android and SwiftUI: a view with only `.onPress` draws no state layer (`bloomOnPress(states = false)`, `BloomPressTarget`'s
  `states` false by default); `.interactionStates(true)` asks for it (a custom row, `SidebarItem`), a `ListItem` draws its own.
  As on the web ([interaction states](../docs/interaction-states.mdx)), the layer is a role's, not every press's.
- BloomUI's like toggles pop as a press turns them on (`Button(…).popOnActivate()`): BloomSocial's story heart (`StoryViewer`) and
  `ReplyActions`' like (Gemies' replies). The dislike, and the rest of each row, are unchanged.
- A press on a control inside a pressable row or card (a Button, a Chip, a `.link`, a toggle, a menu's trigger, any view with
  `.onPress` or `.onLongPress`) is the control's on every platform, even while the control is disabled or busy (`.loading`): the
  row's `.onPress`, its `.link`, a `NavigationLink` around it and a list row's press never run for it (a tap, a hold, Enter or
  Space), and the row neither lights nor fades for it. Search's Follow opened the person's profile on the web: Follow is busy
  while its status is read and while a follow is sent, and a busy button and a disabled view were `pointer-events: none`, so the
  tap landed on the row; a control turned off under its own press before the row heard it was no control either. One mechanism a
  platform: the web's `inner-press.ts` decides the press's owner once, as the browser starts dispatching it, and every press asks
  it (a `NavigationLink` around a row now does too, and keeps its link shut); SwiftUI's `NestedPress.swift` keeps a disabled or
  busy Button's tap from the row, keeps a row's pressed look off while a control in it is held, and lets a touch on a control
  through the UIKit press a row with a hold draws over its content. Android's Compose already resolves it; a Robolectric test of
  Search's row now holds it there.
- Every Button stands on one base, on the web, Android and iOS: the glass of the toolbar's buttons and of `ButtonGroup`, with its light
  rim as the hairline. Its style and tint choose only the glass's tint and the label's ink: `glass`, `outline` and the neutral tone are the
  neutral glass, `subtle` the glass in the tone's soft colour, `solid` and `glassProminent` the glass in the tone's colour, `.colors(…)`
  and `.inverted()` the glass in their fill; `plain` has no base. The solid material and the outline's one-pixel border (#2016) are gone
  from Buttons, Chips, `FollowButton` and `SocialButton`.
- `FollowButton` is `subtle` in the `accent` tone by default (the theme's soft tint), and Following is the neutral glass, as Edit Profile
  is; it was `support`, and Following darkened its fill.
- `bloom check` rejects a Button given a base of its own (B0500, an error): `.background`, `.border`, `.ring`, `.glass` or `.blur` on a
  Button or a FAB; choose its look with `.tint(…)` (and `.style(.solid)` for the key action).
- `bloom check` rejects a button made by hand around a base of its own (B0500, an error): a pressable `Card`, stack or group whose face
  paints a disc or a pill (`.background`, `.border`, `.ring`, `.glass`, `.blur`) around a lone glyph or label, naming `Button(…).tint(…)`.
  A row spanning its list (`.frame(width: .full)`) and a tile that clips a picture (`.clipped()`, `.aspectRatio`) are content. The emoji
  sticker of a story (BloomUI social) is a Button in the inverse tint.
- `bloom build android --store` fails when the app uses `Notifications` but has no Firebase client for its id: a store release
  that never gets a push token reached people once with no push at all (OxyHQ/Mention#2930). `--release` still warns, and a
  development build (`<id>.dev`), which may have no client, says nothing: debug builds without push are normal.
- `bloom build android --release` and `--store` warn when the app uses `Notifications` but has no Firebase for its id
  (`app.googleServices` unnamed, missing, or without a client for the id): such a build never gets a push token, so no push
  reaches it (OxyHQ/Mention#2930).
- `@Environment(\.scrollToTop)` returns a `Bool`: whether the screen was away from its top (`false`: it was there, nothing moved), the
  page's scroll as Bloom knows it on every platform, so a control does one thing away from the top and another at it (Home's mark: back
  to the top, else its tabs folded) without a scroll state of the app's own. A call that ignores it is unchanged.
- `Skeleton` and `SkeletonGroup` fade in as they first appear, on the `fade` motion (160 ms, in-out quad), on Android, the web and
  iOS: only their opacity moves (the web fades the fill in, so the pulse keeps the opacity), their layout is whole from the first
  frame, and with the system's animations off (`ValueAnimator.areAnimatorsEnabled()`, `prefers-reduced-motion`, Reduce Motion) they
  are there at once. A group fades in as one.
- One top chrome stack per screen (ADR 0020), the same model on the web, Android and iOS: the top toolbar, the row pinned under it
  (`.stickyIndices`: a feed's tab strip, folded or not) and the top content between them (`.floatingContentAnchor()`). The toolbar and
  the strip are filled exactly when scrolled content lies beneath them and transparent at rest: a strip resting at the toolbar's foot
  no longer makes the toolbar opaque before anything has scrolled. Only the live strip counts (the first one shown): a kept tab behind
  the one in front never speaks for the screen (the toolbar stayed transparent with posts under the strip), and a strip folded by its
  `Collapsible` leaves the stack as it shuts (Mention's Home stayed opaque after its logo folded the tabs). A bar's own hairline gives
  way to the strip's line once it is held. The derivation is one function on the three platforms, held to the same cases
  (`runtime/conformance/chrome-stack.cases`).
- The stack's height (the toolbar and the strip it holds) is what sits under the chrome reads: the "N new posts" line, a focused
  row's place (`j`/`k`) and a tab's place under the strip.
- A pull the toolbar's own view draws (`.refreshable`'s `onPull`, Home's mark) stretches the whole stack and the content goes down
  with it in the same frame and back as it is let go, instead of the toolbar stretching over still content.
- A sheet that holds a screen with its own top toolbar draws its grabber inside that toolbar's chrome, its first row: the grabber, the
  toolbar and its edge are one chrome, and the fade starts at the chrome's foot, never under the grabber (the web and Android; Bloom's
  iOS sheets draw no top toolbar of their own yet).
- On Android and iOS a tap on a video's picture (`.controls(.automatic)`) shows the controls, or hides them when they show, as every
  phone player does; it no longer plays or pauses (the play island does), so the Android player does what its own description said.
  A double tap on a side third still skips ten seconds.

### Deprecated

- `.replacesBottomBar(…)`: a warning (B0951) that says what to write. It is lowered before checking onto the new form, the same
  for the DOM, Kotlin and SwiftUI: beside a screen's own bar it is that bar's `tabs` (`()` or `(true)`: nothing, the bar takes the
  tabs' place; `(false)`: `{ tabs: true }`; `(v)`: `{ tabs: !(v) }`); with no own bar `()` is `.bottomToolbar(.hidden)`, `(false)`
  nothing and `(v)` `.bottomToolbar(v ? .hidden : .tabs)`. It is removed once the apps have moved.

### Performance

- Android widgets: a rotation (`rotate:`) parks while the screen is off, its next look WorkManager's least period away, instead of
  waking the device every `rotate:` seconds; the step appends its successor rather than replacing (cancelling) itself, and draws
  nothing with the screen off, so Glance's session ends. Mention's following widget cancelled and re-queued its step every 30 s
  forever, the screen off, and kept a Glance session running beside it.

### Documented

- CI checks the apps that build on Bloom (Mention, Gemies, Allo, oxy; each one's `main`, Gemies' app on its `bloom` branch) against
  every pull request and merge group (`scripts/check-apps-against-bloom.sh`, the `apps` job `CI complete` requires), so a Bloom
  change never breaks an app's `main`: one an app must follow keeps its old API beside the new until the app has moved.
- Every changelog fragment says whether what apps already see changes (`existing: unchanged | changed`), and a change to
  `runtime/`, `ui/` or `stdlib/` that changes it names the `opt-in:` apps use to get the new behaviour or, global by design,
  who `approved:` it and why (`changelog:check`, changes/README.md): new behaviour lands beside the old.

### Fixed

- Android: an `ActionBar` in a `ButtonGroup` is a segment of the island, its content's width with no bleed, as the DOM's
  `.bl-button-group > .bl-actionbar`. Bled in a row that scrolls, the island was 12 narrower than its action (Watch's like, a pill
  narrower than tall).
- Android: `.alignSelf(.stretch)` in a `VStack` makes the view as wide as the column (its room when that is fixed, else its widest
  child's), as Yoga's `alignSelf: 'stretch'` does. Only a row honoured it: a post's date separators were as wide as their label.
- Android sizes `Image(url).frame(width: share).aspectRatio(r)` to `share` wide and as tall as `r` makes it, as the web and iOS
  do: a view's `.aspectRatio` is now drawn inside its `.frame`s whichever is written last, so the frame sizes the box and the
  ratio gives the side it leaves open. Written after the frame, the ratio was outside it in Compose, took the parent's whole
  width and handed the frame a size it could not change (a film's title logo spanned its whole card).
- `canDismiss()` compiles on Android: whether `dismiss()` has somewhere to go back to in the stack in front (a screen under this one, a
  tab other than the first, a tab chosen on the screen in front). Only the web drew it, so an app that called it failed its Kotlin build.
- Android: a glass in a screen's content records its content again when the platform dropped the recording (a fullscreen, a rotation,
  a trim of the window's resources), as a toolbar's glass does. It drew its glass with nothing on it: Watch's action row was empty pills.
- Android applies a `Group`'s modifiers as the web and SwiftUI do: its `.task` (`.task(id:)` too), `.onAppear` and `.onChange` run beside
  its views, what it presents (`.sheet`, `.dialog`, `.fullScreenCover`) is drawn after them, and its scopes (a colour, `.environment`,
  `.haptics`, `.id`) are around them. The Compose backend dropped every modifier of a group but its sheet, so a gate's load never ran
  (Mention's search, lists and feeds waited on their skeleton, Explore's trends never loaded, Oxy's follow button spun forever). What a
  group lets the language say but has no box for on Android (`.testID`) is reported by `bloom check`, rather than lost.
- Android completes a handler's async work after its view leaves, as the language says ("handlers' async closures complete") and
  as the web and SwiftUI do: `Task { }` in a view and a press that waits ran on the view's coroutine scope, and a handler that
  closed its own sheet first was cancelled at its first suspension. Oxy's account menu's "Sign out" (`close()`, then
  `Task { await account.signOut() }`) and the sign-in dialog's `didSignIn()` stopped half way, and Mention showed the old account,
  or a profile that never loaded, until a restart. The handler scope keeps the composition's dispatcher and frame clock; work tied
  to the view's life stays `.task { }`. CI's Android job now runs the runtime's Compose tests on Robolectric (`native_robolectric`).
- Android: an `Image` with no address (an account with no avatar) is the placeholder alone, as the web's `<img src="">`: nothing is
  loaded, nothing fails. An address the image pipeline cannot read fails before any work and is not logged. Each was a
  `MalformedURLException` thrown and logged for every row drawn.
- Android no longer closes when a view asks a `ButtonGroup`'s width (`IntrinsicSize`, a wrapping row): its segments laid out at
  the incoming height, which an intrinsic query leaves unbounded, and `layout()` threw ("Size(318 x 2147483647) is out of
  range"). Mention 2.3.0 closed on every profile whose header has a group of buttons. Every runtime layout that fills its room
  now lays out at `fillWidth` / `fillHeight` (the bound when there is one, else what its children need): a menu's column,
  grouped rows, a table, a meter, a toolbar's accessory, the pagers, the screen stack's layers, the toast stack and a TV video.
  `native_layout_bounds.rs` fails a layout given an unchecked `constraints.maxWidth` or `maxHeight`.
- Android: a store release's bundle carries its native libraries' symbol tables (`ndk { debugSymbolLevel = "SYMBOL_TABLE" }`,
  `BUNDLE-METADATA/com.android.tools.build.debugsymbols`), so Play symbolicates native crashes and stops warning "This App Bundle
  contains native code, and you've not uploaded debug symbols"; the newest NDK the SDK holds strips the libraries the APKs carry.
  R8's mapping was already in the bundle. A library built with its symbols gives them (Allo's engine does now).
- On Android a `replace` with another tab of the screen in front (`@tab`) shows it there, the screen staying, with no step of the history:
  Back leaves the screen instead of walking back through the tabs chosen on it, as on the web. It drew a new screen in place of the one
  in front.
- Android: a vertical `ScrollArea` speaks for its screen as a `ScrollView` and a list do, so the top toolbar's edge arrives with its
  scroll (a post, Explore, Watch, Settings had none), and `.scrollLinked` reads it. The top toolbar's edge reaches the toolbar's foot
  (its band under the controls), as the web's spans its row: it ended at the controls' foot, its ramp ran through the title row, and a
  title over a scrolled page was half veiled.
- Android's system bars take the scheme of the app's colour scope wherever the app sets it: on `App`'s root, or on the view that is all
  of it (`App` is a layout whose body is a root view, Mention's `MentionRoot`), as the web's page takes the colour of the view that is
  all there is of it. Only a view named `App` set them, so on a cold start Mention's status bar kept the device's dark icons on its
  dark theme, and a screen's colour claimed no root scope.
- Android takes a top toolbar's `.headingLevel(n)` (a film page's bar, its title a level below the page's own heading) instead of
  refusing to compile it: the bar's title is a TalkBack heading already, and TalkBack has no levels.
- Android: a `ButtonGroup`'s island and a floating toolbar's button stand as high as a regular Button (44 on a touch screen, one table,
  `buttonRung`), so a text Button beside a group is no taller than it (Mention's profile: Edit Profile beside Insights, Settings and
  "…" was 44 against 36); a bottom toolbar's search plate keeps 36. The web and iOS already drew 44.
- `FollowButton`'s sizes are the Button's three on every platform: `sm` compact, `md` regular, `lg` large (they were the older 32, 36,
  44 rungs), so a Follow stands as high as the Buttons beside it.
- Robolectric (`LayoutBoundsTest`) and SwiftUI tests: a text Button and an icon Button of one size are one height at each of the three
  sizes, and a group is as high as a regular Button beside it.
- `Chip { … }.onPress { … }` runs its press again, on the web and on Android: the press is the chip's Button's (`.onLongPress`
  too on Android). It sat on the box around the Button, and the Button took every tap (on the web through the nested-press rule of
  #1866), so a chip with a press did nothing: a profile's link pills, search's and Watch's chips.
- On the DOM renderer, a function whose view is an `if … else if … else` (its whole body, each arm one view after its `let`s:
  `func tabList(_ key: String) -> View { if let shown = name() { Rows(name: shown) } else { Skeleton() } }`) keeps the arm it
  drew while its tests pick it, as a body's branch does and as SwiftUI and Compose keep a view by its place; the arm's views follow
  the values they draw. Before, its tests were read by the region the call is drawn in, so any write they read built the arm again
  though it picked the same one: Mention's profile drew its whole tab list again (its feed, its rows, its pictures) on each read of
  anyone into its store of people, and the page blinked.
- `bloom dev web` picks up edits made while a build runs. After a compile error, fixing the
  broken file also applies the other edits from the same save.
- A disabled Button is the original's disabled paint on every platform, whatever its style and tint: the one glass base one surface
  step up (the palette's disabled tint) under the quiet text, with no dimming. The web drew the neutral glass, Android and iOS the
  button's own colour at half opacity (a disabled Continue in the tertiary). On Android `.disabled(…)` is the Button's own parameter.
- Android and iOS: the shell's media dock keeps playing as a feed video autoplays into view. A video `.autoplay()` starts is a preview,
  silent beside a kept player playing with its sound and never superseding it (Android's `MediaSound`, pure Kotlin, held on the JVM by
  `scripts/media-sound-conformance.sh`; iOS's `VideoPlayer.silentNow`). Only a video the reader or the app plays takes the sound and
  closes the dock.
- `VirtualList(…).floatingContent(view)` hangs from the foot of the row the list pins (`.stickyIndices`, a profile's tab strip) wherever
  that row is, never over it: Mention's "N new posts" pill covered a profile's tabs while the strip sat under the summary. The web
  places it with CSS anchor positioning (the first pinned row is the list's anchor; the script that measured the pinned rows is gone),
  Android and iOS from the list's own layout, one rule on the three (`floatingLineTop`, `bloomFloatingLineTop`).
- Android: a toolbar's glass buttons (Back, its actions, its icon buttons) composite over the toolbar's own fill. A bar's fill, the
  docked fill a top toolbar takes once a sticky row is held under it, and the toolbars' edges are told to the screen's glass, which
  samples the content and then them, each where it is drawn, from the first frame. The buttons read only the content under the
  toolbar, so on a filled toolbar they looked like holes through it (Mention's feed once its tabs were stuck). The web
  (`backdrop-filter`, over the toolbar's `::after` fill) and iOS (the system's glass over the navigation bar) already did.
- On the web a `Grid`'s cell is never wider than its track: a grid item's least width was its content's, so a card whose one-line
  title is long pushed its column, and the grid, past a phone's window. Its columns now always fit.
- Android accepts `.controlSize` on a stack of buttons and `.size` on `ButtonGroup`.
  The group uses its own size or inherits the surrounding control size. SwiftUI keeps a compact
  icon button in a group at the same height as the other segments.
- The shared development server for an app with a locked Bun toolchain follows its own checkout. Source compiler builds and retries for other apps leave it running.
- iOS: `Viewport.shared.tv`, as Viewport.bloom has it: Apple TV (tvOS) is a TV, an iPhone, an iPad and a Mac are not. oxy's device sign-in reads it, and stopped Gemies' iOS build.
- Android: a payload case named like a type its enum writes (`case message(Message)`) takes a `_` in its Kotlin class
  (`Entry.Message_`), as a case named like Kotlin's `List` already did: the class shadowed the type inside the sealed interface, so
  it was `data class Message(val _0: Message)` and no `.message(m)` compiled. A routable enum's route table names its cases the
  same way.
- Android: an Optional's `map` to a view for a view prop (`trimmed: quote.map { q in Body(text: q) }`) is the lambda that draws
  that view when there is a value (`quote?.let { q -> @Composable { … } }`), not the drawing itself, a `Unit?` Kotlin refused.
- Android: a view whose body is one `if` (or `if let`, `else if`) whose every branch's root grows takes the room left in its caller's
  row or column, as on the web and SwiftUI: the call passes Compose's weight in, which only a body that was one plain chain got. A
  branch that does not grow, or a missing `else`, passes none.
- Android: a token held as a value (returned from a function, chosen by a ternary, held in a `let`) is the runtime's constant for the
  spec's token, as an argument's is: `.xxs` is `Corner._2xs`, never `Corner.xxs`, which no runtime class has. `QRCodeView(style: .dots)`
  compiles on Android again (its finders' corner rung is chosen by a function).
- An engagement action's pop (`Action(…).popOnActivate()`) stops at rest on Android and iOS when the action turns off while it
  plays (an unlike, or a like the server refused and the write rolled back): Android's glyph stayed scaled with its ring drawn,
  as the change cancelled the pop half way. The pop and the count's roll play on the motion tokens (`EngagementMotion`, generated
  from `spec.motion.pop`, `spec.motion.roll` and the scale's `dip` and `swell`), and never with the system's animations off
  (Android) or under Reduce Motion (iOS).
- `.onEndReached` on the web asks for the next page when the end of a list is in reach and there is something to ask, whichever came
  second. A list too short to leave the end's reach (a feed's first page of two posts) was told where its end was once, when its
  handler was empty (the next page is none while a read is in flight), so the next page was never asked for and scrolling did
  nothing; a page that landed with no new row left the end in reach the same way. The handler coming back, and rows added or
  removed, now put the end in front of the observer again, and a length is marked as asked only when there was a handler to ask.
- Native builds on Windows resolve imports from installed packages on the same drive as the app, including BloomUI and BloomSocial.
- A chunk shown while a language's strings were on their way kept its English: the language's catalog loaded the strings of the chunks
  shown when it was asked for and applied itself, so a lazily loaded screen or dialog that began loading in between had no part in
  the new language and drew its words in the old one. Every chunk shown has its strings in the new language before it is applied.
- BloomSocial's stories viewer shows its people as the app has them now (`storyLive`: the tray, a profile's ring and a tile hand it
  the people it opened with, each as they are now): a story deleted from the "…" menu leaves the viewer, a reveal unlocked shows,
  and a person left with no story (their last deleted, a mute) is stepped past, or the viewer closes. It kept a copy taken when it
  opened, so a deleted story went on playing. Seen marks and hearts made while it is open change nothing it draws (`storyKept`).
- The story holds still while its "…" menu is open, so the action chosen is the story's it was opened on; send is drawn only when
  the app shares (`onShare`); a link or a mention pressed closes the viewer before the app goes there, as a shared post does,
  instead of opening the page behind the viewer's sheet.
- BloomSocial's stories viewer turns to the next person the same way whatever moves it: the end of a person's last story, a tap past
  it or back from their first, the arrows and the keys turn the cube as a swipe does, onto the very page that was drawn beside it.
  The pager's pages read the person in front, their item and the opener's start only where they use them (`StoryPage` takes
  `people` and its `index`, its body keeping the person and the item), so a turn no longer built the page it turned to anew, blank;
  a step lands on the story the person's page already shows (`storyShown`, `storyLanding`), and each person stays the same value
  while unchanged (`storyKept`), so a highlight read while the viewer is open no longer starts the story in front again. The tray
  keeps the person it opened at as the viewer's start (`front` only follows the person in front, for the fold back).
- Android: a matched sheet whose source changes while it is up (a story viewer's person in front, `.glassID(front, scope)`) hands
  its close to the new source and stays as it is. It unfolded from the new source again over a still copy of itself, hiding the
  stories viewer's turn: the end of a person's last story seemed to jump to the next. Whether it is matched is settled when it opens.
- BloomSocial's stories viewer plays a person's story from its start each time it turns to them, a video too (`StoryMedia(restart:)`
  seeks it to 0 with its bar), and previous on the very first story starts its video again with the bar; a video left playing went on
  from where it was while its bar started over, and ended the story early. A video's bar waits for its own length and playback, never
  the video before it (a second video ran on the first one's length until its own came). The story holds still while the app is out
  of sight (`AppLifecycle`): a hidden tab came back to a bar already full and the next story.
- The stuck chrome (the top toolbar and the row a list pins under it, `.stickyIndices`) is drawn over every row that scrolls under it,
  whatever the row raises. Web: each list row is its own stacking context, so a row's `.overlay()` layer, a video, a transform or a
  glass stays at the row's level, under the pinned strip (rows of the first screenful whose overlay tied the strip's level were drawn
  over it). Android: the pinned row is above any level a row asks for (`.zIndex(n)`, a focused row), and the glass of rows passing
  under it, which the screen draws after its content, is cut where the pinned row is. Apps still use no z-index.
- iOS: a view's builder prop that takes parameters (`item: (Int) -> View`) handed to another view's slot hands its parameters on (`{ p0 in AnyView(item(p0)) }`): BloomUI Carousel's drum stopped Gemies' and every pull request's iOS build.
- iOS: a field's `.focused($on)` (TextField, TextEditor, Search) is its text input's focus, the field's own `focused(_:)`, as on Android; on any other view `.focused($on)` is the view's focus, BloomUI's new `bloomFocused(_:)`, which iOS lacked. A settings text field stopped Gemies' iOS build.
- iOS: a node's view a `let` holds (`let row = ListItem(title).padding(.vertical, .xs)`) given more of the node's own modifiers later (`row.prefix(image)`) is one chain, so they configure the node as in a chain written whole, instead of an `AnyView` that has none of them: Gemies' chat rich blocks stopped its iOS build.
- Swift now preserves an absent view and wraps a supplied view in `AnyView` when a component passes an optional view to a node's options, including the background of `SubscriptionPlans`.
- iOS: a node's own modifier in a `.when(flag)` variant (`HStack(spacing: .sm) { … }.when(collapsed) { v in v.spacing(.none) }`) is the node's own modifier with the variant's value while the flag holds and the one before it otherwise, as Android takes it, instead of a call SwiftUI's variant view does not have: BloomUI's sidebar logo stopped Gemies' iOS build.
- `.tracking()` on a `TextField` or a `SecureField` is drawn on Android (the field's `tracking` and `trackingPoints`, its words and its
  placeholder) and on iOS (the field reads the tracking its chain hands down), where Android refused it as unsupported.
- Android TV: every window Bloom presents over the app on a TV hides the system bars, as the app's own window does: a sheet (a film's
  About sheet no longer shows Android's status bar), a dialog, a confirmation, the keyboard's overlay and a menu that takes the focus.
  One rule in `PresentationWindow.kt`, read from `LocalTv` ([TV](docs/tv.mdx) §3); the exit dialog no longer hides them itself.
- Android TV: the TV player's chrome hiding no longer takes the focus from a control. Hidden, the chrome stays composed (only its opacity
  goes), so Captions, an action or the caption keeps the focus, and the first key there only shows the chrome again with the focus where it
  was; the picture's keys (the pager, the seek, the centre's pause), Skip's, the media keys and Back still act at once. A touch on the
  hidden chrome only shows it ([TV](docs/tv.mdx) §4).
- Android: a video no longer plays on with its sound when the reader leaves the app (home, another app, the screen off). One rule
  for every player (`MediaLifecycle`, on the app's foreground that `AppLifecycle` reads too): leaving the front pauses every video
  playing, its decoder at once, the media dock's too, and nothing starts behind the app; back in front none plays again with its
  sound, only a silent preview autoplaying on screen. A video floating in picture in picture keeps the app in front and plays on.
  iOS follows the same rule (`BloomVideoLifecycle`, from `AppLifecycle`).
- Android: a video's poster shows only until the view has drawn its media's first frame, never again after it. The pool taking its
  decoder away (a screen pushed over Clips, another reel that plays, the feed's video handed to its page and back) put the poster back
  over a TextureView that still held the last frame, so every reel flashed its poster on the way back; the view now keeps that frame
  until the decoder draws again (`VideoFirstFrame`, held on the JVM by `scripts/video-first-frame-conformance.sh`).
- The web gives a view across its row with `.aspectRatio(r)` (`.frame(width: .full).aspectRatio(16 / 9)`) the height `r` makes
  it, a height of its own: a child filling its height (a card's picture) no longer makes it grow into the room of a taller
  sibling, so a card beside a taller one in a row (a film's card beside a video's with its author) keeps its picture at its
  ratio, with no empty band under it.
- On the web, a screen's colour claimed while the colour engine's solver has not come yet (a profile opened from a post in the first
  seconds of a page) no longer hides the shell and the whole page until it comes: the views a claim is laid on (its panel, the shell,
  the page) keep the colour they wear until the claim's palette is there; only the screen whose colour it is waits. The solver is also
  asked for at the reader's first press or key, not only once the first screen has settled, which a feed playing a video may not do
  for seconds. Measured on a Pixel: the page was hidden about 190 ms on the first coloured profile after a load.
- The web names an `Image` given `.label(text)` as it names one given its `alt`: an image role on its box with the label as its
  name, and the label as its `<img>`'s alt. The label alone on the box (no role, a generic element) was not read, and the picture
  stayed `alt=""`, decorative: a labelled logo that was a page's heading gave that heading no name.

## 2.2.0

### Added

- Android draws `Text(…).contentTransition(.numeric, value)` and `.contentTransition(.roll)` (the Compose backend reported them
  unsupported): each character that changed rolls out and its successor in, aligned from the end as a number's places are (or the
  whole text with `.roll`), up when `value` rose and down when it fell, over `roll`; the first text and every text with the
  system's animations off are set at once, and TalkBack reads the whole text once (`RollingText`).
- Android draws `ChartPlot`'s `.tint(tone)` (the first series in a sparkline's tone: a price up or down), `.referenceLine(f)` (a
  previous close, dashed), `.bars([f])` (volume bars from the floor) and `.labels([text])` (the hovered category's words over the
  cursor, TalkBack's value), and moves its plots as the web does (`PlotMotion.kt` over the plain `PlotGeometry.kt`): a plot's and a
  `Sparkline`'s first data is drawn in from the leading edge over `restack`, new data morphs from the line shown over `roll` (each
  series read on the union of both lines' points, so neither end jumps and a live update hands over from where the line is), and
  neither plays with the system's animations off; each frame only redraws. Scrubbing a `ChartPlot` (with a hovered binding) or a
  `Sparkline` (with `.activeIndex`) is one shared modifier: a mouse as it passes, a finger drawn sideways (up and down still
  scrolls) with a haptic tick on each category, the arrow, Home, End and Page keys when focused, Escape or losing focus to clear,
  and a slider to TalkBack. `compiler/crates/native/scripts/plot-motion-conformance.sh` holds the geometry, the morph, the scrub's
  hit-testing and keys and the motion's clock to the web's values (`runtime/plot-parity.generated.json`).
- `AvatarGroup(…).ringColor(.transparent)`: a stack with no ring, its faces the whole size and overlapping by a third with no gap
  between them (the old kit's `ringWidth={0}`), for a facepile over a picture where no surface colour is behind it (Mention's Clips
  "Following" tab). The DOM, Compose and SwiftUI draw it alike; every other ring colour keeps the 1 point ring.
- `ChartPlot` moves and scrubs, on one implementation it shares with `Sparkline` (the web's `plot-motion.ts`, Android's
  `PlotMotion.kt`, SwiftUI's): its first data is drawn in from its leading edge (`restack`), new data morphs from the line it shows
  (`roll`; each line read at every point either has, so neither end jumps, whatever their counts, and a live price slides its last
  point), neither under reduced motion; each frame sets its paths and nothing is built again. With a `hovered` binding it scrubs: the
  pointer or a finger drawn across it, the arrow, Home, End and Page keys when it is focused (Escape clears), haptic ticks on Android,
  and to assistive tech it is a slider whose value is the hovered category's label; it returns to none (the latest value) on release.
- `ChartPlot(…).tint(.positive | .negative | .neutral | .accent)` (the first series in a sparkline's tone: a price up or down),
  `.referenceLine(fraction)` (a short-dashed line across: a previous close), `.bars([fractions])` (a bar per category from the floor:
  a volume) and `.labels([text])` (the hovered category's words over the plot, on its cursor and inside it).
- `Sparkline` draws in and morphs as `ChartPlot` does; its scrub stays opt in (`.activeIndex($index)`) and takes the same keys.
- `.colorPalette(_:)`: the palette of a view's colour as a server solved it where the colour was saved (a profile's, an account's
  theme), so the view is drawn in it on its first frame with no solving on the page: a profile with its own colour no longer waits
  for the engine the first time it is opened. A palette names its colour and its engine (`PALETTE_ENGINE`); one of another engine
  is not drawn. Android and iOS take it as nothing (they solve on the device).
- `Text(…).contentTransition(.numeric | .roll, value)` on the web (`content-transition.ts`; the DOM reported it unsupported), as SwiftUI plays it: a change rolls each character
  that changed (aligned from the end, as a number's places are; `.roll` the whole text), up when `value` rose and down when it fell,
  over the view's `.animation` timing or `roll`; the first text and reduced motion set it at once, and assistive tech reads the whole
  text once.
- `.corner` by side on every runtime: a view's several `.corner`s are one shape, each setting the corners its side names over what an
  earlier one gave them (`.corner(.xl).corner(.xsPlus, .trailing)`: round outside, tight on one side). Android draws them as one
  `CornerRadii` (its clip, background, border, ring and focus look), iOS as one `UnevenRoundedRectangle` (`bloomCorners`); two clips
  had cut each corner by the larger radius. The web writes each corner's longhand (`corner-sides.test.ts`), where a side's `.corner`
  had rounded every corner.
- `VirtualList(…).defaultScrollAnchor(.bottom)` (SwiftUI's) and `.onAwayFromBottom { away in … }`: a list that starts from its end, as a
  conversation does. Its rows rest at the foot of their room, it opens at its newest row in its first frame, and a row arriving while the
  reader is at the end keeps the end in view; away from it nothing moves under them, and `.onAwayFromBottom` says so. The web does it in
  CSS (`scroll-initial-target`, `overflow-anchor` while the end is in view, `vlist-bottom-anchor.test.ts`) and places a screen drawn after
  the page loaded at its end with its scroll restoration; Android lays out a reversed `LazyColumn` (`FirstFrameLayoutTest`: the last row
  at the foot from the first frame); iOS takes SwiftUI's `defaultScrollAnchor`.
- `GroupedSectionCollapse(open) { rows }` is drawn by the web, Android and SwiftUI (the spec had it; no runtime drew it): a grouped
  section's rows shown while `open`, revealed and hidden in place over the kit's row reveal (320 ms on `cubic-bezier(0.22, 1, 0.36, 1)`).
  Its rows are the section's: the first set apart from the row above the collapse, the others from each other, by the section's
  separator; shut it is no row (no separator, no room). In a `Group` beside a row it holds that row's details (accounts' activity).
  The web draws it as `Collapsible` with the section's separators (`nodes.css`, `.bl-grouped-collapse`); Android as `Collapsible` over
  the section's rows layout (`Views.kt`'s `GroupedRows`, where a row that takes no room now takes no separator either); SwiftUI as the
  rows in the section's flex layout, faded in and out.
- `bloom check` refuses an icon made by hand: `SVGIcon("M…")` on an icon's grid (no view box, or a square one of 16, 20, 24, 48 or
  960 units) is B0530, and an `.svg` under the package's `assets/` on an icon's grid or in an `icons` folder is B0531. Both point to
  `Icon(.name)` and to adding the missing mark to Bloom's set. The checker resolves `Icon(.name)` from the set's own table
  (`icons::NAMES`), and a tab's selected glyph and an active action's are the glyph's `Fill` form.
- `.imageSeed(url)` is a colour modifier like `.seed`: the DOM's `m$imageSeed`, Android's `ColorScope(imageSeed = …)` and iOS's
  `.bloomColorScope(imageSeed: …)`, with the rest of the recipe and the scheme.
- iOS: `AccountScope`, `AccountScoped`, `AccountRetention`, `accountStore`, `AccountLeft`, `HTTPClient.scoped()` and `PerAccount` in the Swift runtime, with the standard library's rules (AccountScope.bloom and AccountViews.bloom, which the web and Android compile): a store per account, kept or made anew, `limit` accounts at most, the account last in front during a cold boot, `forget`, `forgetAll` and `keep(only:)`, and a scoped client that sends nothing once its account left and throws `AccountLeft`, a cancellation. Gemies' and Mention's per-account stores and screens compile for iOS.
- SwiftUI draws `ChartPlot(series, $hovered)` (it did not): `.style`, `.shape`, `.gridLines`, `.palette`, `.tint`, `.referenceLine`,
  `.bars` and `.labels`, with the web's and Android's geometry and colours. A finger drawn across it sideways or the pointer over it sets
  the hovered category (a selection tick on each), none once it lifts or leaves; VoiceOver adjusts it, its value the category's label.
- The SwiftUI plots move as the web's do (`PlotMotion.swift`, held to `runtime/plot-parity.generated.json`): a plot's first data is
  drawn in from its leading edge over `restack`, new data morphs from where the lines are over `roll`, neither under Reduce Motion; the
  canvas is redrawn each frame only while something plays. `Sparkline` moves the same way and takes `.activeIndex($index)` (a drag
  scrub, the hairline and the dot, adjustable for VoiceOver).
- BloomUI's `Text` takes `.contentTransition(.numeric | .roll, value)`: SwiftUI's numeric text, or the whole text moved in from below
  when the value rose (from above when it fell).
- iOS: `QueryCache` (`get`, `set`, `update`, `update(where:)`, `remove`, `pending`) and Data.bloom's `Mutation` in the Swift runtime, with the web's and Android's rules: `optimistic:` edits the cache at once and is undone when the call throws, `reconcile:` puts the server's answer in its place, `rollback:` decides what a failure leaves, `isPending` and `error` follow each call, `success:` and `failure:` are toasts, and `Mutation.make` keeps the `@Model` stores' layer. The keyed readers (`@Query` of a key, paged queries, invalidation) stay the web's and Android's for now.
- BloomUI: `MediaCard(label:onPress:) { poster }` (MediaParts), the one way to build a media tile: a plain Card in the radius scale's
  `sm` corner, pressed whole, with the D-pad's focus look on the picture alone and its label for screen readers. A press on a painted
  view now names it beside Bloom's Button.
- `Meter(value, total).segments(values, tints)` (and `ProgressBar`'s): a bar of several shares, drawn by the web, Android and SwiftUI.
  The fill is each value's share of `total`, one after another from the leading end, each in its tint (the fill's without one),
  square, the track's corner rounding the bar's ends; past `total` a share is cut and an empty or negative one draws nothing; it stays
  one progressbar of `value` of `total`. The web draws a row of boxes as wide as their shares (`.bl-meter-segmented`), Android and
  SwiftUI a layout that places each share at its width (no spacer). Accounts' storage bar (each category's bytes of the quota in its
  colour) is the first app to draw it. `SplitBar` is a labelled bar split in two with its values under the ends, not this.
- BloomUI's `UsageCard` draws its usage bar as one `Meter` with `.segments` (`usageBarShares`) instead of a `ZStack` of one `Meter`
  per bucket laid over each other; `usageBarLayers` and `UsageBarLayer` are gone (nothing else used them).
- `OpenerPage` (standard library, `Browser`): the other end of a `PopupWindow`, beside `EmbeddingPage`. A page opened as a popup
  knows whether it has an opener (`OpenerPage.hasOpener`), answers it once with a JSON message at exactly one origin
  (`OpenerPage.answer(_:to:)`: never `*`, never an opaque `null` origin; a second answer is refused) and closes its own window
  (`OpenerPage.close()`): an identity provider's `response_mode=web_message` and its approved screen closing itself. No opener off
  the web: Android and iOS answer false and close nothing.
- `Pager($page, count) { index in … }` (Compose's `HorizontalPager(pageCount) { page -> … }`): a page for each index below `count`, of
  which the closure draws only the one in front and the one on each side of it (the page a turn shows is ready); every page is the
  pager's own box, which holds a far page's room with nothing in it, so a story viewer of fifty people draws three and writes no empty
  page of its own. The closure takes the index and draws a view or nothing (`View?`). The DOM's `PagerPages` builds each page under its
  own root as it comes near and lets it go when far (`pager.ts`), Compose's `Pager(selection, count) { index -> … }` composes only the
  near ones, SwiftUI's `Pager($page, count) { index in … }` a `ForEach` of boxes. The children form (`Pager($page) { … }`) is unchanged.
- A pull to refresh drawn by the app's own view: `.refreshable({ refreshing, onRefresh, onPull: { progress in … } })` tells the app the pull's progress as it changes (0 to 1 at the threshold, held at 1 from a release past it until the app says it is refreshing, 0 then and after, never at the first frame) and the list draws no indicator of its own, so a screen makes its toolbar's logo the indicator, as Threads does. The list's own gesture is the pull and the rows never move for it. Android ticks a haptic as the threshold is crossed (the gesture's own on Android 14+) and, with animations off, fades its standard disc in with the pull instead of turning it; iOS reads the scroll's own geometry and phase from iOS 18 (the system's spinner before it).
- A screen's top toolbar stretches with a pull drawn by the toolbar's own view: a rubber band towards 48 points, its row's items centred in the taller bar, back in 0.3 s once let go, the content staying where it is (Android and the web; not under reduced motion).
- `SVGIcon(…)` as a pull to refresh's indicator, as Threads' logo draws itself: `.trace(progress)` gives the mark way to its light track and runs a dash along its stroke as far as the pull is to its threshold, leaving it at the threshold, the mark growing with the pull; `.traceLoop(on)` runs the dash back and on while refreshing and, turned off, draws the stroke in whole and brings the mark back with a halo; `.traceStroke(path, width)` is the stroke they follow (a letter's centre line), `.traceAccent(colour)` the halo's colour. Under reduced motion it fades instead. One frame function on the web, Android and iOS.
- A route reads a query value under any name its address uses, a keyword of the language (`screen`, `type`, `default`) or no identifier
  (`redirect-uri`) included: `@query("screen") let startsAt: String?` on a file route's screen, and `@route("/login?screen=:startsAt")` (the
  names after a `?`, `name=:label` joined by `&`) on a hand-written `Routable` case. The DOM's navigator reads and writes the query under that
  name; `bloom check` names a query value that is no value of the case or is the path's, a name read twice, and a tab address with a query
  (ADR 0010).
- The app's screensaver ([Screensaver](docs/screensaver.mdx)): `"screensaver": { "screen": "screensaver/index.bloom", "idle": 300,
  "system": true }` in bloom.json's `app` (`Screensaver(screen:idle:system:)` in `App(…)`), a file declaring
  `public struct Screensaver: View`. The app's own host draws it full screen after `idle` seconds (60 at least, 300 by default) with
  no input while the app is in front and nothing keeps it awake, on Android (TV, phone and tablet), the web and iOS; any input wakes
  it and is swallowed with the rest of its key or press, and the app is where it was, its focus included. With `system: true` the same
  view is an Android dream (Android TV's screensavers, a phone or tablet while it charges or is docked). The setting's mistakes are
  B0811, the screen's B0870. A development build shows it on
  `adb shell am start -n <id>.dev/<id>.MainActivity --ez bloom.screensaver true` (Android) or `__bloomScreensaver.show()` (the web).
- `.keepAwake()`: while the view is drawn the screen stays on and the screensaver waits. `.burnInDrift()`: the view moves a few points
  along a slow figure eight (`spec.screensaver`). `@Environment(\.screensaver)`: the standard library's `ScreensaverContext?`, which
  host draws the screensaver, `none` outside one.
- Android: every key, touch, pointer and wheel of the app's windows goes through one entry, `BloomInput`, before the views and the
  shortcuts.
- While a screensaver shows its focus starts inside it, and a directional key (up, down, left, right) goes to its own screen first: one
  an `.onMoveCommand` there takes is its own; every other key (centre, Back, play/pause, a directional key nothing takes) wakes it.
- `ScreensaverSettings.shared` (standard library): `isEnabled`, observable, and `setEnabled(_:)`, the person's choice to turn the app's
  own screensaver off, kept for the app on the device (on by default); off, the in-app host never starts. The system's dream is the
  system's to turn off.
- `app.screensaver.on`: the form factors the screensaver runs on (`"tv"`, `"phone"`, `"tablet"`, `"desktop"`, `"web"`; every one by
  default), the in-app host and the dream alike: `"on": ["tv"]` gives the TV bundle both and the phone build, the web and iOS none. One
  of phone and tablet alone is told apart on the device (Android's smallest width, 600 dp and over a tablet; iOS's idiom). B0871 for an
  unknown or empty entry.
- The spacing scale has a step at 48, `4xlPlus` (`.xxxxlPlus` in Swift-style code), the 8-point rung between `4xl` (40) and `5xl`
  (60): a page's foot (Oxy Accounts' signed-out page ends 48 above the window's bottom). A padding, a gap or an inset written as
  `"48"` is B0511 with `.xxxxlPlus` as its fix; the web's `space` table, Android's `Space._4xlPlus` and iOS's `Tokens` carry it.
- BloomSocial's `StoriesTray` takes live rooms (`rooms: [StoryRoom]`, `roomColors`, `onRoom`), drawn after the reader's own tile and
  before the people as Twitter's Spaces sat in its fleets row: `StoryRoomTile`, a capsule in the live colour with the room's first two
  people's faces overlapping (`StoryRoomFaces`, on `AvatarGroup`), "+N" for the others, the room glyph on a disc cut into its corner
  and the room's name under it (`storyRoomName`: the title, else "Alex", "Alex + Sara", "Alex +3"); `storyRoomLabel` reads
  "<name>, live with N people".
- SwiftUI: a `BottomSheet`'s `.presentationDetents([.medium, .large, .fraction(0.3), .height(240)], selection: $detent)` is drawn: the sheet is SwiftUI's own, resting at those heights (`.presentationDetents`, its selection both ways), on Bloom's fill, corner and grabber, its content able to present Bloom's sheets in turn. A `PresentationDetent` value in the list, or the whole list a value, is drawn too. It was reported (`bloom check --platform ios` failed) since the previous release. The standard library's `PresentationDetent` is `BloomPresentationDetent` in Swift (`Renames.swift`: SwiftUI's own is opaque).
- A `TextField` and a `SecureField` take `.textAlign(…)` and their `.font(…)`s (a size or a ramp step, and a face that keeps the size:
  `.font("24").font(.mono)`) set the words typed and the placeholder, as a `TextEditor`'s do: on the web (the input reads the field's
  size, face and alignment, centred words between equal insets), on Android (`TextField(font =, textAlign =)`) and on iOS (the
  field's own `bloomFont` and `textAlign`; a `TextEditor`'s `.font` too). On iOS a text's `.font(.mono)`, `.font(.display)` and
  `.font(.systemMono)` are a face that keeps the size, as on the web and Android, instead of resetting it to the default.
- `TopToolbar(view).presentation(.media)`: the toolbar of a piece of media, drawn over it where it is written (a story's author, time,
  sound and menu over its picture), in the flow as a section's toolbar is. It speaks for no screen (no Back, no edge, no grabber, not the
  sheet's header), its title is the app's view as it is, its items keep their own look and change with the media at once, and it ends with
  the close of the sheet or dialog the media is shown in, drawn as the media's own controls are: the glyph alone, plain, white over the
  picture (toolbar contract §6). The DOM's `bl-media-toolbar`, Kotlin's `MediaToolbar` (the sheet's `LocalSheetDismiss`) and SwiftUI's
  `MediaToolbar`, whose sheets now hand what closes them to what they draw (`bloomSheetDismiss`); a `TopToolbar` of another presentation
  drawn where a view goes is still nothing on iOS.
- The TV bundle ([TV](docs/tv.mdx) §1): `app.tv` (`"tv": { "banner": "assets/tv-banner.png" }`, `TV(banner:)`) and
  `bloom build android --tv` (and `run android --tv`) build the app for Android TV and Google TV from the same sources, in
  `.bloom/native/android-tv`. Of a file's platform alternatives the TV bundle compiles `X.tv.bloom` first, then `X.android.bloom`,
  `X.native.bloom` and `X.bloom`; a `.tv.bloom` file enters no other build. Its manifest is a TV launcher's (`LEANBACK_LAUNCHER`, the
  320 × 180 banner, Leanback required, no touch screen or GPS required), its `versionCode` is `build:` plus 1 000 000 000 (one package
  on Play's phone and TV tracks), and its activity draws the TV host: the overscan (`spec.tv.overscan`, 5 % of each side) as the
  window's safe area, the dark scheme unless the app sets one, and the page's colour to the screen's edges.
- `Viewport.shared.tv`: the app runs on a TV (Android's UI mode; on the web a screen with no pointer), for a shared view that chooses
  a TV structure.
- Android TV: the exit dialog has **Screensaver** between Keep watching and Exit where the app has a screensaver for this device
  (`app.screensaver.on`): it closes the dialog and shows the screensaver now, Instagram TV's Gallery ([TV](docs/tv.mdx) §2).
- Android, the D-pad ([TV](docs/tv.mdx) §2): a `Button` the focus is on inverts its fill (the foreground colour as its fill, the
  background as its label, in its own shape; no ring, no shadow), and while keys drive the app every scroll holds the focused view at
  `spec.tv.focusPivot` (0.3) of its length from its leading edge, so a row's focused card stays put while the row moves under it
  (`BloomFocusHost`, at the app's root). Touch shows and scrolls as before.
- The D-pad's focus ([TV](docs/tv.mdx) §2), SwiftUI's names: `.focusSection()` (a row, a rail, a control bar the focus enters as one
  and comes back into where it left), `.defaultFocus()` (where the focus starts: a section's first entry, a screen's first stop),
  `.onMoveCommand { direction in … }` (`MoveCommandDirection`: `.up`, `.down`, `.left`, `.right`), `.onPlayPauseCommand { … }` and
  `.onExitCommand { … }` (the remote's Back), and `.focusable()` drawn on Android and the web. Every view the D-pad can focus (a press,
  a focusable) wears Bloom's focus look while a key's focus is on it: it grows by the new `focused` scale (1.05) and rings in the
  foreground colour, concentric with its corner, with no shadow; touch never shows it. On Android a screen of a navigation stack is a
  focus section, so Back gives the focus back to the view that pushed the screen. A token written as a case compares with a value of
  its set (`direction == .left`). SwiftUI draws the ones the platform has (tvOS and macOS); an iPhone has no D-pad.
- `.focused($on)` on any view (SwiftUI's `.focused`), not only a field: whether the D-pad's or the keyboard's focus is on the view or
  inside it, both ways; setting it true moves the focus there (a TV page's Back to its first card, the card a person came from), on
  Android (`bloomFocused`) and the web.
- A `Menu` on a TV is the anchored panel under its control, never the engine's glass menu: opened from the D-pad its first row has the
  focus, its rows wear the focus look and Back closes it.
- BloomUI's `TVTabs` (the `TVShell` module): a TV page's tabs as pills, the one in front filled, chosen as the D-pad's focus moves onto
  them; one focus section, entered at the tab in front.
- Android TV: Back walks back before it leaves, a TV app's chain ([TV](docs/tv.mdx) §2): in a row (`ScrollArea` along `.horizontal`),
  from a card past its first, the focus goes to the row's first card and the row back to its start; anywhere else the focus moves one
  step towards the screen's leading edge (from a row's first card into `TVShell`'s rail, which opens); with nowhere left to go the TV
  host asks "Exit <app>?" with Keep watching (focused) and Exit.
- Android TV: a section of a page the scroll's top or bottom edge cuts (a shelf: its title and its cards) is dimmed to
  `spec.tv.partlyShown` (60 %) until it shows whole or holds the focus.
- BloomUI: `MediaCard(preview:)` plays the preview (a video, muted) in the picture's place once a TV's focus has rested on the card for
  `MEDIA_CARD_PREVIEW_DELAY` (870 ms); on a TV the remote's Centre held opens the card as a press does.
- BloomUI: `TVShell`'s rail is 66 points wide closed (`TV_RAIL_BAR`; `TV_RAIL_INSET` is gone, the rail's content set in by the scale's
  `sm`), opens and closes on the `slide` motion (200 ms), and the page under the open drawer is nearly hidden (a 90 % scrim).
- BloomUI's `TVKeyboard` ([TV](docs/tv.mdx) §6): the TV's on-screen keyboard, a TV app's search keyboard as a grid of Bloom's Buttons
  the D-pad moves over, one focus section. `TVKeyboard(text: $text, onSearch: { … })` types into the screen's text: four rows of seven
  characters and an action (delete, clear, the numbers' page `123?`, the accented letters' page `àé`; `abc` back to the letters), then
  the space bar and Search. What a key does is plain functions (`tvKeyboardRows`, `tvKeyboardType`, `tvKeyboardPage`), held by
  `bloom test`.
- Icons: `backspace` and `spaceBar` (Material's `backspace` and `space_bar`).
- Android TV: the TV player's chrome offers a video's captions (`.captions([…])`) with a Captions button at the end of its bar, naming
  the track on, whose menu is Off and each track, moved through with the D-pad; down from the picture reaches it when the app gives no
  actions.
- The TV player ([TV](docs/tv.mdx) §4): in the TV bundle a `Video` with controls is driven by the remote. Its picture takes the
  focus; the centre plays or pauses, left and right seek ten seconds, down goes into the control bar (up comes back), and with the
  controls hidden up and down are `.onPreviousVideo` and `.onNextVideo`. The media keys (play, pause, fast forward, rewind, next,
  previous, captions) work wherever the player's focus is, Back hides the controls before it leaves, and its media session is always
  on (the Assistant's "pause" and "next"), its previous and next the app's. No full-screen button: the TV's player is the screen.
- `app.tv.routes` ([TV](docs/tv.mdx) §1): the routes the TV bundle carries, as their files' places in `app/` (`"watch/**"`). The
  toolchain writes the TV's `RouteScreen` (`RouteScreen.tv.bloom`), which draws only those, and the TV build leaves out every other route
  file, the layouts of folders with none of them, and the modules only they import. The `Route` enum stays the app's.
- `.playerActions([VideoAction(label:icon:)])` and `.onPlayerAction { index in … }`: an app's actions as buttons beside play in a video's
  control bar (Android, the web; kept on iOS), one press of right from play on a TV (Mention's Replies and channel).
- `.onFocusChange { focused in … }` (SwiftUI's): whether the keyboard's or the D-pad's focus is in the view, on it or inside it, each
  time that changes, on Android (`hasFocus`), the web (`focusin`, `focusout`) and SwiftUI.
- BloomUI's `TVShell` ([TV](docs/tv.mdx) §5, §6): `TVShell`, the TV's page with a narrow rail at its leading edge (the account at the top,
  then the destinations as the sidebar's `SidebarNavItem`s, Bloom's Buttons, and the app's own at its foot) that opens over the page as
  a drawer with their names while the D-pad's focus is in it, the page dimmed under it; the rail and the page each a focus section.
- `web.pages` in `bloom.json` (ADR 0013, "Pages of their own"): an address answered by an HTML file of the package instead of the
  app, as a sign-in bridge a popup opens, which must not load the app (`{ "/bridge": "web/bridge.html" }`). `bloom build web`
  bundles the file's module scripts (with what they import) and stylesheets into hashed files of the build; the Worker holds the
  page's HTML and answers its address with it, `200`, under the security settings of that address (`web.security.routes`), its
  policy hashing the page's own inline scripts. A page at an address a route of the app has fails the build; `bloom check` names a
  mistake in `web.pages` (B0811).
- `web.security.routes[…].appSources` (ADR 0013): whether the app's sources apply to a route's pages as well as its own. `false` makes the
  route's sources its pages' only ones (a route states exactly what it reaches); unwritten it is `true`, except for a route that makes its pages
  sensitive in an app that is not, which takes none of the app's (a sign-in page never reaches the app's analytics beacon or a third party)
  unless it says `"appSources": true`. `bloom check` names a value that is not a boolean.
- A sensitive page is `base-uri 'none'`, served without the build's `<base>`, and `Cache-Control: … no-transform` (no edge feature or proxy
  rewrites it, so nothing is injected, the zone's analytics beacon included).
- `web.security.routes` in `bloom.json` (ADR 0013): a policy per route in the Worker `bloom build web` writes. An address in file-route
  syntax (`/login`, `/devices/[id]`, `/docs/[...rest]`) to what its pages change of the app's `web.security`: `sensitive`, `webAssembly`
  and `trustedTypes` replace the app's, its sources (`connect`, `images`, …) are added to the app's. The most specific route that
  matches an address decides its page's Content Security Policy and headers; every other address keeps the app's. An identity
  provider's sign-in pages (`{ "/login": { "sensitive": true } }`) live in an app with a normal policy. `bloom check` names a mistake
  in a route (B0811).

### Changed

- `bloom check`: a left arrow with its right arrow beside it (a button of the same stack whose glyph is that arrow turned right) is a step
  through a sequence, Previous beside Next (a story viewer's arrows at the card's sides, a table's pages), not a Back made by hand (B0520):
  Back has no Next. A left arrow alone, or one whose right arrow is in another stack, is still B0520. BloomUI's pagination drops the
  exception it kept for its Previous.
- BloomSocial: `storyCardLead` is gone. Nothing draws the room before a shared post's card any more (`.layerAlignment(x: storyCardAcross(shared), …)` places it since #1937).
- Every committed `*.generated.*` file has its generator again, and the guard that fails a hand edit has no exception left:
  the Markdown parsers are typed source (`runtime/web/src/markdown-parser`, recovered from the React kit they were bundled from,
  answering as the bundle did) instead of `markdown-parser.generated.js`; iOS's theme data (Presets, Tokens, Constants,
  EngineTables) and the Bloom engine's preset labels are written from the paint engine (`scripts/paint-engine/native.ts`); the
  compiler's token-parameter table from the spec (`compiler/scripts/generate-token-params.mjs`, which adds the parameters the
  spec gained since it was last written). The glyph set (`glyphs.ts`), the runtime's named glyphs (`icons.ts`), the compiler's
  table of the language's entries (`entries.rs`) and the codemod's tables (`classnames.json`, `entries.json`), whose generators'
  sources are gone, are plain source.
- Android TV: Back in a `Grid` returns to its top row's first cell, as in a row ([TV](docs/tv.mdx) §2), then to the rail and the exit
  dialog, Instagram TV's chain.
- Android TV: a rail's destination is the stack's foot, not a screen over the root: Back walks its panes (Settings' detail back to the list,
  the list to the rail) and never returns to Home, and the destination takes the focus as it comes in.
- Android TV: the exit dialog hides the system bars, as the app's window does.
- Android TV: the overscan is part of Bloom's safe area inside the TV host (`bloomSafeDrawing`, from the window's size), which every
  `.safeAreaPadding()`, `@Environment(\.safeAreaInsets)` and the player read; the page's colour and a row's scroll reach the screen's
  edges. The TV page is the background colour, the focused scale is Android TV's 1.1, and the host hides the system bars.
- Android TV: the player's chrome is the TV's (the author and caption at the leading side, the app's actions at the trailing side, a
  thin progress line between the times), not the phone's bar.
- BloomUI: `TVShell` keeps its rail composed and hides it on a full-screen page (`rail: false`); the rail's glyphs are larger and plain.
- Android TV: a row keeps its focused card where it is until it would leave the row, then shows it at the edge (the least scroll); a
  page's column keeps the row at the pivot. The focused scale is 1.05.
- Android TV: the window's first focus waits for the app's start (a `.defaultFocus()` that starts every section) or the first key, so
  no section remembers a place the person never chose.
- BloomUI: `TVShell`'s rail opens over the page as a drawer (the page dimmed and left where it is) with an optional `footer`, its rows
  sized to their glyph and name; the page's section starts past the closed rail.

### Performance

- A page starts without the colour engine's solving (about 47 KB, 13 KB compressed): `bloom build web` solves the app's own
  preset (`App(colorPreset:)`) into the page, and the page keeps the palette of its own colour for its next load, so the solver
  (`paint-engine/solve.ts`) is loaded only when a view names another colour, or once the first screen has settled. Nothing is
  drawn in a colour it does not have: the first frame waits for the solver when the colour the page saved needs it (with the
  catalog and the stylesheet), and a view whose colour is being solved is not shown until it is. Gemies' and Mention's first
  load is 34 KB smaller (9.5 KB compressed).
- Android and SwiftUI: the toast stack sizes the rows behind to the front one in the same layout pass (a Compose `Layout`, a SwiftUI
  `Layout`) instead of measuring the front one and handing its height to the next frame, and narrows them against their own width as
  they are drawn (`graphicsLayer`, `visualEffect`). The rows behind no longer come in at their own height (on iOS, the whole stack's)
  for a frame.
- Android: `Slider` reads its track's width from its gesture's own box instead of keeping it in state, and the media viewer no longer
  subcomposes its screen (`BoxWithConstraints`) only to read the height a drag-to-dismiss compares with.
- SwiftUI: a top toolbar whose title comes with the scroll keeps the scroll offset only within the title's 20-point reveal, so a scroll
  past it does not render the toolbar again at each frame.

### Fixed

- Android's `Text(…).contentTransition(…)` rolls over the view's `.animation` timing, its length and its curve, as the web does
  (`.animation(.fade, value)`, `Animation.timingCurve(…)`), and over `roll` only when the view has none; it rolled over a fixed
  400 ms `roll` whatever the chain said. `RollTiming.kt` reads it, held on the JVM by `roll-timing-conformance.sh`.
- Android draws a stack's `.axis` and a multiline `TextField`, which it reported as not drawn: `VStack` and `HStack` take `axis`, set or turned by a breakpoint's variant (`.when(.lg) { v in v.axis(.horizontal) }`), the same children laid along the other axis with their weights and alignment (the DOM's flex direction); `TextField(…).multiline()` wraps its text over several lines, the field growing from its single-line height with its first line where a single line sits, and Return is a new line unless `.submitLabel` says otherwise. Peable's two-column page and its form fields were the eleven problems its Android check failed on.
- Android: a top toolbar with a stacked title (`.titleLayout(.stacked)`: a portrait over the name, BloomUI's `conversationToolbar`) keeps
  the content clear of the title. The title hangs below the toolbar's row and the screen's band ignored it, so in a short conversation
  the first day label rested behind the name's capsule. The title now tells the screen its height and the band reaches its foot
  (`topToolbarRoom`, held by `tests/jvm/TopToolbarRoomConformance.kt`), as the web's toolbar foot already did.
- Android: a text field (`TextField`, `SecureField`, `Search`, `TextEditor`) whose binding holds another text than the one shown (a
  change from code, a binding that changed what was typed) keeps the caret and selection in place in the text around the change
  (`keptSelection`), as the web does; it put the caret at the end.
- Android: what a top toolbar measures below its band (a stacked title, a page's tabs in `.accessory { … }`) is the content's room in the
  frame it first appears in. The room was told after layout (`onSizeChanged`) and reached the content a frame later, so a conversation's
  first line and a page under its tabs moved once after their first frame. The screen now measures its toolbar before its content, the
  toolbar writes the room as it is measured, and lists and scrolls read it as they are laid out (`ChromeInsets.topReserve`), as the
  bottom toolbar's room already was. Held by `native_first_frame_layout.rs` and the Robolectric `FirstFrameLayoutTest`.
- Android: every view a Bloom app compiles, and every composable of the Android runtime, names its applier
  (`@Composable @UiComposable`; a home-screen widget's views, drawn by Glance, are left to inference). Compose's applier
  inference otherwise walked the whole composable call graph from each unannotated function, and a release compile of a
  whole app (Mention) overflowed the Kotlin compiler's stack (`StackOverflowError` in `compileReleaseKotlin`) on Linux's
  1 MB default; with the targets named it compiles in a third of that. `ui_composable_targets.rs` fails on a
  runtime or emitted composable that names no applier.
- A web build's page and runtime never read the document's `<base>`: the head names the routes' chunk file under the app's base and resolves the
  strings' catalogs against it, and the runtime resolves a route's chunks, a picture the app packs (`App(resources:)`) and a relative
  `Image("assets/logo.png")` against the app's base (`--base`). A page served without `<base>` (a sensitive one, `base-uri 'none'`) loads
  everything at every address, `/mcp/link` included.
- `bloom test` registers the package's string catalogs (its own, its `path:` dependencies' and Bloom's words) before its tests
  run, as the web page does: `String(localized:)` of a key the catalogs hold is its text in a test too, not the key (oxy's
  account screens, whose web build takes English from the catalog, failed five tests on `legal.termsOfService.title` and the like).
- Android: `Deferred`'s modifiers (`.frame`, `.padding` and every universal one) go on a box around what it draws, as the DOM's wrapper
  carries them; they were reported, and Oxy's sign-in panel kept every app that reads it from compiling for Android.
- `bloom dev web`: a save that compiles to what the page already runs (the file written again as it was, or written in two steps and seen between them) tells the page nothing; it sent a second `update`, and the page evaluated its modules again for nothing. A save after problems is still news, so the page clears them.
- `bloom dev web --port 0` listens on a port the system picks and names it in the line that says where the page is. A port picked by its caller and let go could be taken by another process while the first build ran.
- Android and SwiftUI: a dialog button's `onPress` runs once the dialog has gone, after `.onDismissed`, in the order the buttons were pressed, as on the web; it ran at once, under the closing dialog. A button with `shouldCloseOnPress: false` still runs at once and leaves the dialog up. One contract, documented on `.buttons` and held by the web's test, Android's (`ActionsAfterExit.kt`, run on the JVM by `dialog-actions-conformance.sh`) and SwiftUI's (`DialogActionsTests`).
- Android: an `Avatar` with no `.size` is 40 (`xl`), as on the web and SwiftUI and as the docs say; it was 32 (`md`). The default is the spec's (`nodes.avatar.defaults.size`), which `generate:dom` writes for every runtime (`tokens.avatarDefaultSize`, Kotlin's and Swift's `avatarDefaultSize`), and the spec's generator checks it is a token of the node's set.
- iOS: `MediaRender`'s `compose`, `join` and `transcode` hear `onProgress` on their caller's actor, as the runtime's other progress does (`HTTPClient.putRange`, `Documents.fetch`): an app function that is no actor's hands its own progress on with nothing sent (oxy's `encodedForUpload` stopped Gemies' iOS build).
- iOS: the runtime compiles again: `.onFocusChange` reads the view's own focus state (`@FocusState` and `.focused`) and tells each change. It called an `onFocusChange` SwiftUI does not have ("cannot find 'onFocusChange' in scope"), which stopped every iOS build, a new app's included.
- iOS: `HTTP.putFileRange` and `HTTP.upload` report the bytes a finished upload sent. URLSession
  samples its progress, so a small body could be sent and answered with no progress callback, and
  the last count the app heard was 0.
- Web: a view placed in a `ZStack` by `.layerAlignment(x:y:)` with a width that is a share of what it is in (`.frame(width: "45%")`, a
  story's shared post card) takes that share of the stack, as Compose and SwiftUI measure it. The share was taken of the `auto` column the
  layer's grid gives the view, which is the view's own width: the card drew at a share of itself. The layer's column is now the share
  (`x fr 45% (1 − x) fr`) and the view fills it; a share that changes places it again.
- `String(localized: key, locale: …)` in a view's body is shown in the locale the call gives. The view's own locale was added beside
  it, and the call failed as "this parameter is given twice" (B0207); a call without `locale:` still takes the view's.
- A native build chooses each file's platform alternative before it works out the modules the program needs: a module only another
  platform's file imports (an `X.web.bloom`'s) is no longer compiled into the Android app.
- BloomSocial checks clean with no exception, so `bloom test` runs its tests (53, the live-room tray's among them), and it draws as
  before. The four places `bloom check` took for hand-made chrome are now Bloom's structure: the story's head is its toolbar over the
  media (`TopToolbar(author).presentation(.media)`), which ends with the close of the viewer's sheet that Bloom draws; the pager holds
  the room of a person far from the one in front itself (`Pager($page, users.count) { index in … }`); a shared post's card is a layer of
  the story at the fractions of its place (`.layerAlignment(x:y:)`, its width a share of the frame); and the Previous story arrow beside
  Next story is a step through the reel, which `bloom check` no longer takes for Back.
- iOS: a type's codec handed to a container's (`Array.encode(languages, String.encode)`) compiles with Xcode 26: the Swift backend writes the array's type out (`[String].encode(…)`) and the codec with its type (`String.encode as (String) -> JSONValue`), so Swift infers nothing there ("generic parameter 'Element' could not be inferred", OxyCore's sign-up, which stopped Gemies' iOS build).
- iOS: a toolbar built from a view handed to a function (BloomUI's `conversationToolbar`) compiles: `.titleVisual { visual() }` is a view builder, so the handed `() -> any View` is drawn erased, and `.titleAction(label, action)` takes an optional label (none: no press), as on the web ("no exact matches in call to instance method 'titleVisual'", "value of optional type 'String?' must be unwrapped", which stopped Gemies' iOS build).
- iOS: a struct that keeps an `HTTPClient` is `Sendable`, as the runtime's client is, so a main-actor caller hands it to an async function without "sending … risks causing data races" (OxyCore's `HttpAuthTransport` from OxyNativeHost's sign-in, which stopped Gemies' iOS build).
- iOS: an `Int` handed to a `Double` parameter is converted (`Double(n)`), as the language widens it (spec 4.2) and Kotlin already does: `.fit(maxSide: encoding.photoMaxSide)` in oxy's upload quality stopped Gemies' iOS build.
- iOS: an optional view prop, unwrapped and handed to another view's builder slot (`if let actions { Reveal(actions: actions) }`), compiles: the Swift backend erases it for the slot (`{ AnyView(actions()) }`), as `() -> any View` fits no slot's type parameter ("type 'any View' cannot conform to 'View'", BloomUI's ThreadBubble, which stopped Gemies' iOS build). A view's own builder props are still handed on as they are.
- iOS: a public async function that is the main actor's says `@MainActor`, so a module that calls it with a closure compiles on Xcode 26 (Swift 6.3 does not see another module's default isolation when it checks what a call sends; Gemies' chat turn stopped its iOS build).
- iOS: `SubscriptionPlans`' `terms` given text is drawn as a `Text` (the web and Android take text or a view), and `Array.encode` of a `[JSONValue]` writes the runtime's `[JSONValue]` instead of the checker's `Foreign(unknown)`: oxy's Plus screen and profile fields stopped Gemies' iOS build.
- iOS: `.toolbarLeading { … }` written as a builder (its controls chosen by an `if`) compiles: TopToolbar takes it as `.toolbar { … }` already did, and the Swift backend hands it a view builder. It was a plain closure SwiftUI could not take as a view ("type '() -> ()' cannot conform to 'View'", Gemies' exchange, which stopped Gemies' iOS build).
- Web: a control in a top toolbar's title (a view with `.onPress`, a tab, a Button, a link or a field in the title's place) takes its
  own press. The toolbar's strip lets the pointer through to the content (`pointer-events: none`) and only its sides, its search,
  its accessory and a `.titleAction` took it back, so a tap on a title's control reached the content under it: Mention's Clips
  "For You" and "Following" tabs played or paused the reel instead of switching the feed. The title's text and its box still let
  the pointer through, and a title hidden over media (`.titleReveal(.onScroll)`) is pressed by nobody.
- The TV bundle requires no hardware a TV may lack whatever its permissions imply: the location (and its GPS and network) and Bluetooth
  (which LiveKit's SDK merges in) are `required="false"`, so Play offers it to every Android TV.
- Android TV: the app starts with the focus on the page's first card, not on the first view the system finds (a TV's rail, the
  account's sign-in): a `.defaultFocus()` that is every section's start takes the focus while it is not the person's yet, and a screen
  pushed in front (a channel) starts at its own.
- Android TV: left from a row reaches the rail; the rail keeps one Button per destination as it opens, so the focus stays on it.
- Android: a remote's arrows and centre are never a `.keyboardShortcut`; a keyboard's still are.
- Android: a stack places a child by its box when its grid root does not see all of it (a `.safeAreaPadding()` outside it): the next
  child starts where it ends, never over it.
- Android: `@Environment(\.pathname)` in a root layout around a `NavigationStack` is where the stack is (it was always `/`).
- Android TV: down from the player's picture goes into its chrome's actions (Replies).
- Android TV: a screen in front always has the focus (its `.defaultFocus()`, else its first view, as soon as a focusable view joins it:
  no timer), so a page with the rail hidden (a player, a channel) never leaves the D-pad with nothing to move.
- Android TV: Back never shows the player's controls: the first Back hides them when they are shown, the next leaves the player.
- BloomUI: `TVShell`'s rail marks the destination in front with a short accent bar while closed, its rows run across the open drawer,
  and the drawer opens and closes on the `expand` motion.
- BloomUI: `TVShell`'s rail runs its surface to the screen's edge with its content at a 24-point keyline (`TV_RAIL_INSET`), and grows
  into the drawer as one rail (its width on the `expand` motion, the names it reveals clipped to it).
- A playing `Video` keeps the screen on, on every platform: on Android the screen went off in the middle of a video, which never held
  it on. It holds the screen while it plays in front (`.keepAwake()`'s hold), and lets go when it pauses, ends or leaves.

## 2.1.0

### Breaking

- The language's `BarListCard` node, which no runtime drew (B0960 on the web, nothing on Android or iOS), is gone from the spec: the name
  is BloomUI's `ChartCards` module's view (`import ChartCards`).
- The language's `AreaChartCard` and `TokensChartCard` nodes, which no runtime drew (B0960 on the web, nothing on Android or iOS),
  are gone from the spec, and with them the `areaVariant` set: the names are BloomUI's `ChartCards` module's views
  (`import ChartCards`), drawn over the new `ChartPlot` node.
- The language's `Code`, `Pre`, `CodeLines` and `CodeBlock` nodes, which no runtime drew (B0960 on the web, nothing on Android or iOS),
  are gone from the spec, with their own modifiers (`language`, `lineNumbers`, `highlight`, `languageLabel`, `filename`, `diff`,
  `copyable`, `onCopy`) and the `codeLinesSize` set: the names are BloomUI's `Code` module's views (`import Code`), whose options are
  their parameters. The space scale gains 13 and the line heights 23px (the code lines' `md` ramp).
- The language's `ComposerPanel` node, which no runtime drew (B0960 on the web, nothing on Android or iOS), is gone from the spec:
  the name is BloomUI's `ComposerPanel` module's view (`import ComposerPanel`).
- The language's `DataTable`, `DataColumn`, `DataTableFilter`, `DataTableSearch`, `DataTableSelect`, `Pagination` and `RowActions`
  nodes, which no runtime drew (B0960 on the web, nothing on Android or iOS), are gone from the spec: the names are BloomUI's `DataTable`
  module's views (`import DataTable`). `dataTableStyle` is the table's own `tableStyle`.
- The language's `FileUpload` node, which no runtime drew (B0960 on the web, nothing on Android or iOS), is gone from the spec with
  its own `.file`, `.uploadProgress`, `.onFileSelected`, `.onUploadComplete`, `.onReject`, `.picker`, `.allowedExtensions`,
  `.maxBytes` and `.fileIcon`: the name is BloomUI's `FileUpload` module's view (`import FileUpload`).
- The language's `SettingsTextField` node, which no runtime drew (B0960 on the web, nothing on Android or iOS), is gone from the spec:
  the name is BloomUI's `SettingsDialog` module's view (`import SettingsDialog`).
- The language's `StatCards`, `StatCard` and `UsageCard` nodes and the `statCardsVariant` token set, which no runtime drew (B0960 on the
  web, nothing on Android or iOS), are gone from the spec: the names are BloomUI's `StatCards` and `UsageCard` modules' views (`import
  StatCards`, `import UsageCard`).
- The language's `TagField` node, which no runtime drew (B0960 on the web, nothing on Android or iOS), is gone from the spec with its
  own `.tagSuggestions`, `.allowsCreate`, `.onMaxReached` and `.normalize`: the name is BloomUI's `TagField` module's view
  (`import TagField`).
- The standard library's `NavigationStack(action:)` is a view (`FAB(…)`), not a `Tab`; the Kotlin backend hands it to the stack's floating bar as a
  content it composes, as `BottomBar(…).action(…)`'s, so its label and glyph follow what they read.
- The spacing scale and the flow are errors now in every package `bloom check`, `bloom build` and `bloom dev` check (`Options::strict_layout`, for the package's own files: a package it depends on is held by its own check, with the compiler it pins; a lone file and the compiler's fixtures keep warnings): a number where a step of the scale goes is B0511 (it was a warning; `bloom fmt --fix-only` rewrites each to its nearest step), and `.margin`, `.position`, `.zIndex` and an `.offset` by a token are B0508 errors. An offset the view computes (a drag's distance, a rail an animation moves) is motion and stays a warning. Mention, Gemies and Peable moved first (oxy's move waits for the compiler release it pins); BloomUI and the standard library need none of the four.

### Added

- `AccountScope` in the standard library: the account an app shows now (its account says who, `follow`), and what belongs to it.
  `AccountScoped { account in Store() }` keeps one copy of a viewer's store per account (`.kept`, restored when the person switches
  back, or `.whileInFront`), forgotten when the account signs out of the device (`forget`, `keep(only:)`, `forgetAll`);
  `accountStore(name, account)` is a key-value store of one account; `PerAccount { RouteScreen(route:) }` draws a screen for the
  account in front and makes it again for another; `HTTPClient.scoped()` binds a client to the account in front, and a request it
  would send once another is in front is not sent and throws `AccountLeft.error(account)`, a cancellation (`isCancelled`).
- `Avatar(…).size(64)` and `AvatarGroup(…).size(56)`: an avatar's diameter past its rungs (`xs` 20 to `xl` 40), written out or
  computed (`.size(logoSize)`), as the kit's Avatar took any number. The checker refused a number there (B0502, B0201); the DOM,
  Compose and SwiftUI draw it at that diameter with the kit's letter (0.45 of the disc past 40: 29 on a 64 logo). SwiftUI's
  initials now follow the same scale under 40 (12 at 24, as the DOM and Compose; it drew 10).
- `BottomBar(tabs)` with a list of tabs compiles on the web and Android (the list as it is on Android, `barTabs` on the DOM), and the web
  build imports the glyph of every `Tab(…, icon: "…")` the package writes, wherever it is written, so a bar or a stack drawn from such a list
  finds them.
- `view.overlay(other, .top)` on a view value draws on Android (`BloomOverlay`: over the view at the alignment, sized by it, taking no room),
  as on the web; it emitted a `.bloomOverlay` the runtime does not have, so apps wrote a `ZStack` on Android and `.overlay` on the web.
- Android's glass bottom bar is 12 from the window's sides, the DOM's (`horizontalInset`): it was 8, so the capsule was 8 wider than the
  web's and the FAB 4 nearer the edge.
- The web and Android draw a card's parts (they were B0960 and unsupported): `CardHeader { … }`, `CardBody { … }` and `CardFooter { … }` are columns 16 in from the card's sides (the header 16 from its top and 8 above what follows, the body 8 above and below, the footer 8 under what precedes and 16 from the bottom, its actions a row at the trailing end, 8 apart), `CardTitle(text)` is 17 on 22 semibold in the card's ink and `CardDescription(text)` 14 on 20 in the muted ink, each capped by `.lines(n)`: the kit's card, so a page's titled card is `Card { CardHeader { CardTitle(…); CardDescription(…) }; CardBody { … }; CardFooter { … } }`. iOS does not draw them yet.
- `bloom check` warns on three more shapes Bloom's bases replace: a press on a bare `Icon` or on a `Text` drawn as something to
  press (the accent's ink, an underline, `.role(.link)`) that is no `.link(…)` ("See more" in the accent: `Button(…).style(.plain)`;
  a rich text's runs, drawn per item of a `.map`, are content); a name, handle, title or address in an `HStack` row (or in a column
  of it) with no `.lines(…)`, which wraps the row or overflows its card; and an empty stack or a `Spacer()` given a size, a gap made
  by hand where the stack's spacing or a padding belongs.
- `bloom check` holds a screen's chrome to Bloom's toolbar in every package's own files, the rules the apps kept as scripts of their
  own (Gemies' `check-toolbar-chrome.mjs`, Mention's `validate-sheet-headers.mjs`): a Back made by hand (B0520: a left-arrow button,
  and on a screen a `.onBack` that only dismisses or a view that takes `onBack` only to hand it on), a second menu button (B0521), the
  menu on a pushed screen, read from the app's routes and `NavigationStack(root:tabs:)` (B0522), an edge away from its toolbar (B0523),
  a top bar (B0524), a close (B0525) or a sheet's title row (B0526) of its own, and a spacer box (B0527). An exception is a line of its
  file that says why, `// bloom:allow B0527 <why>`, which fails once it keeps nothing (B0528). The toolbar contract's §9 lists them.
- The web and Android draw `Collapsible`, `ChipRow` and `Tooltip` (they were B0960 and unsupported), as the kit drew them:
  - `Collapsible(open) { … }`: its content, shown while `open` is true (the screen draws the trigger). It opens by its height (on the web its grid row, nothing measured) while the content fades in, over the kit's 300 ms ease-in-out or, on the web, `.revealMotion(.present)`'s (Android plays the kit's); reduced motion (Android: animations off) opens it at once. Shut, it takes no room and nothing in it takes the focus or a press (`inert`, hidden from assistive technology), and the focus inside it goes back to where it was; open and at rest it stops clipping. `.revealsOnAppear()`: drawn open, it opens from nothing. `.keepsMounted(false)`: its content leaves the page once it has shut.
  - `ChipRow { … }`: its chips in a row that scrolls sideways, 8 apart (`.spacing`), a group named by `.label`, with `.ringInset` of room on every side for a chip's focus ring (4) and `.contentInset` more at both ends. On the web its ends fade over 18 where there is more to see, by the row's own mask moved by a scroll-driven animation (nothing measured, no view over the chips), and a mouse drags it; Android draws no fade, as the kit's native row.
  - `Tooltip(trigger, content)`: `.help`'s bubble around a trigger that keeps its own box, in the kit's sizes (`.size(.sm)` 12 on 16 medium 6 by 10 in with an 8 corner, the default; `.md` 14 on 20 medium 8 by 12 in with a 10 corner). On the web it shows once the pointer rests on the trigger (a desktop's 1 s, or `.openDelay`), at once for the keyboard's focus and never for a touch, under the trigger or `.side(.top)` above it; a view can be its content. On Android a hold past the long-press time shows it. `.presented($open)` shows it while true and is told when the pointer, the focus or a hold shows or hides it.
- Bloom's own words (Back, Cancel, Close, Try again, Done, Save, Delete, Edit, Share, More, Remove, Search, Send, Copy, Add, OK, Next,
  Loading…), translated in Mention's fifteen languages (`runtime/assets/strings.json`) and registered under `bloom.` in each language a
  build ships, after the app's and its packages' catalogs: `String.common(.cancel)` reads one (`CommonString`).
- `compact(rounding: .towardZero)` on `Int` and `Double` never rounds a count up to a figure it has not reached (`9,999` is "9.9K", not
  "10K"), and `FloatingPointRoundingRule` names the rule (Swift's own on iOS). `Duration.unitsText` writes a length's two largest units
  ("1h 5m", "5m 3s", "42s"), as a timer or a live room says how long.
- `Mutation(success:failure:)`: what a call tells the person when it succeeds or fails, as a toast (a cancelled call says nothing), so a
  save is the mutation and its button's `.loading(save.isPending)`.
- The web and Android draw `Dialog(…).presentAt(base, { sm, md, lg, xl })` (it was B0960 on the web and not drawn on Android), resolved
  when the dialog opens and kept until it has gone: `.center` the card, `.bottom` Bloom's bottom sheet flush with the window's foot (the
  grabber its first row, a pull down closes it unless `.dismissOnBackdrop(false)`, at most `.maxHeightRatio` of the window, 0.9),
  `.left`, `.right`, `.start` or `.end` a side sheet the window's height on that edge (`start` and `end` follow the writing direction),
  460 wide (or `.frame(width:)` on the web) and never closer than 24 to the other edge, 28 round on the corners away from its edge,
  sliding in and out over 280 ms. A map names the placement from each breakpoint up, its base below the first:
  `.presentAt(.bottom, { md: .right })`. The map's values may be written as tokens (`{ md: .right }`), each checked against `dialogPlacement` as the base is. On Android a dialog's centre is
  the centred card from `md` (480 at most, growing from 0.96) and a detached sheet on a phone, as before.
- The web and Android draw `.dialog($open, Dialog(…))` (B0960 on the web, unsupported on Android): the dialog presented from the view
  while the binding holds, as `Dialog(…).presented($open)` is, in the view's theme.
- The web draws `.basis(length)` and `.wordBreak(…)` (they were B0960). `.basis` is the view's `flex-basis` (a space rung, a share of the parent, `fit` or points), its length along its stack's axis before the room left is shared; Android sets it as the view's width in a row and its height in a column (a weight after it still shares the room left), nothing outside a stack (it wrote a `bloomBasis` the runtime did not have). `.wordBreak(.all)` lets a text's line break between any two letters (`word-break: break-all`: a hash, a key), `.wordBreak(.words)` only inside a word too long for its line (`overflow-wrap: break-word`); Android's `Text` takes it too (it was passed a parameter the runtime did not have): `.all` fills each line before it breaks (Compose's greedy `LineBreak.Simple`), `.words` is the platform's own breaking. iOS draws neither yet.
- The web draws `.hoverHighlight()` on a `VStack`, `HStack` or `ZStack` (Bloom's `SubtleHover`; it was B0960): the theme's wash (`--wash`) behind the stack's children while a mouse is over it, faded over 150 ms; a finger hovers nothing. `.hoverHighlight(active)` washes it while `active` is true, the pointer aside, so several views light up as one (Mention's feed: every post of a thread while one of them is under the pointer). An inset shadow paints it: no view of its own, over the stack's background and under its children. Android takes it too: `hoverHighlight = active` on the stack's composable, the wash cross-faded behind it while true; bare (`null`) it draws nothing, as a finger hovers nothing (the emitter wrote `true` for the bare form, a wash that never went away).
- The web draws `Rating` (it was B0960): a star, the value and the count under one accessible name (`Rated 4.9 out of 5, 128 reviews`), `sm` (a 14 star over 13/18) or `md` (16 over 14/20); `.style(.stars)` fills five stars to the value (`.fillValue`, or the value read as a number, a localised `"4,5"` included), each star one box masked to its outline and painted to its share, from the line's start in either direction. `.count`, `.countStyle(.reviews)`, `.showsValue(false)`, `.starSize`, `.tint`, `.starTint`, `.countTint` and `.emptyTint` as the kit's. Android and iOS do not draw it yet. Mention's feed marketplace draws its feeds' stars with it.
- `formatted(currency: "FAIR")`: FairCoin, a currency ISO 4217 has not, written with ⊜ where the locale writes a currency's symbol and
  spaced as CLDR spaces one (`⊜12.50` in English, `12,50 ⊜` in Spanish, `⊜ 12,50` in Dutch), with 2 to 8 decimals unless
  `fractionDigits` says otherwise. Math.bloom's `ownCurrencies` is the one register of such currencies; the web (Intl), Android (ICU's
  currency symbol) and SwiftUI (`NumberFormatter`'s) read it.
- `compact(currency:)` on `Double` and `Int`: a compact amount in a currency, ISO 4217's or Bloom's own (`⊜1.2K`, `1,2 mil €`), as
  `Intl.NumberFormat`'s compact currency writes it, on the web, Android (also before Android 11, whose ICU has no compact currency) and
  SwiftUI.
- Android's currency amounts and compact numbers round halves away from zero, as the web and iOS do (`1,250,000,000` compact was "1.2B").
- `compiler/crates/native/scripts/number-format-conformance.sh` holds Android's currency formats to the web's, string for string.
- `.faircoin` and `.faircoinFill` are names of Bloom's icon set (`FaircoinIcon`, `FaircoinFillIcon`), so `bloom check` takes them and
  Android draws them (`Icons.faircoin`).
- `Button(icon: .close, label: "Close")`: the one Button configured as Bloom's own icon buttons are (icon-only, neutral, plain, a circle,
  compact), named by its label; with no label a glyph that is one of Bloom's words (close, more, share, edit, delete, add, search, copy,
  back, send) is named by that word in the person's language. A modifier after it replaces the default it names. A `TopToolbar` that
  names no `.backLabel` names its Back with Bloom's "Back" in the person's language. Both on the web, Android and iOS: the native
  emitters draw the written forms as the web's lowering rewrites them.
- `InstalledApps` in the standard library: `InstalledApps.isInstalled(android:ios:) -> Bool` says whether another app is on the
  device, for an app that hands a screen to its sibling when it is there. Android asks the package manager for the application id
  `android` (installed and enabled; Android 11+ answers only for a package `queries:` lists), iOS asks `canOpenURL` about the URL
  scheme `ios`, and the web is always false. The Kotlin is linked only into an app that names the module.
- `queries:` takes `.scheme("allo")` (`bloom.json`: `{ "scheme": "allo" }`): the iOS project lists the schemes in `Info.plist`'s
  `LSApplicationQueriesSchemes`, which `canOpenURL` needs, and Android ignores them. A scheme that is not lowercase letters,
  digits, `+`, `.` and `-` starting with a letter is B0811.
- One length on every platform (the spec's `lengths`, ADR 0016): a token, a percentage of the parent or points. On iOS it is
  `Tokens.Length` (a string or float literal makes one; `Tokens.Space`, `Padding`, `Margin`… are its aliases), so a `Space` an app
  declares holds `"55%"` as on Android and the web, and a frame reads it as that share of the parent (in a stack, of the stack's room).
- Mention compiles and launches on iOS: the Swift backend reorders a view's arguments where a value goes, marks a function's function
  parameters `@escaping`, defaults a view's optional children (any subset may be given), erases a view function's early returns, wraps
  an awaiting press in a task, keys `.task(id:)` by a tuple (`BloomKey`), renames a method that shares a stored member's name, draws a
  slot's chosen view as its builder, erases a long run of sheets, and reads a text's characters, `compare`, a variadic's element and
  the standard library's `Duration` as Bloom does. BloomUI gains `Accordion`, `Popover`, the media views (`SnapshotView`, `Placed`,
  `Filtered`), `FileDrop`, ActionBar's look (`size`, `axis`, `tint`, `showZeroCounts`), per-side corners, numeric flex and tracking,
  `Loading.style`, TextField's prefix, suffix, caret and key commands, and the standard library's `MediaRender` types.
- The theme's nine chart series are colour roles: `chart1` … `chart9` and their emphasis `chart1Active` … `chart9Active`, wherever a
  colour goes (`.foreground(.chart2)`, `Meter(…).tint("chart2/14")`). The web draws them from `--chart-<n>` and `--chart-<n>-active`, which
  the page's and a scope's stylesheet now carry (a `Sparkline`'s accent is the chart blue there too, as on Android, not the primary);
  Android from the palette's chart colours; iOS from the theme's resolved chart colours.
- The opacity scale has `14` and `26` (a bar list's rows), the tracking scale `0.06em` (a chart card's caption).
- `Tabs(…).separator(.none)`: the underline strip without its own baseline, for a row around it that draws the rule (a card's header,
  edge to edge), on the web, Android and iOS.
- Android: `Meter(…).barCorner(.sm)`, the track's and the fill's corner (the fill's end is rounded as on the web).
- `ChartPlot(series, $hovered)`: a cartesian chart's plot, drawn by the DOM (an SVG) and Android (a canvas): each series' line as
  fractions of its height, stacked (`.style(.stacked)`), from the floor (`.overlap`) or one fill under a line with its zeros dashed
  (`.line`), `.shape(.curved | .sharp)`, `.gridLines([fractions])`, `.palette(n)` (the theme's chart colour of the first series), and
  at the hovered category a dashed cursor and a dot per series. The pointer over it, or a finger drawn across it, sets `hovered` to the
  nearest category (`none` when it leaves). iOS does not draw it yet.
- `Item(…).avatar(picture, shape?)`: a menu row takes a `DestinationAvatar` and a silhouette (`ShapeName`, or a choice between two:
  `personal ? .circle : .squircle`), lowered to the DOM's `m$avatar` and to Compose's `Item(avatar:avatarShape:)`.
- `ProgressOutline(value, total)`: a task's progress as a stroke round the outline of the box it covers, drawn over it with
  `.overlay(ProgressOutline(progress, 100))`: as big as its room, the line `.thickness` wide (2) inside its edges, following its
  `.cornerRadius` (16), from the top centre clockwise, round capped, in `.tint` (the primary), closed at the whole total and easing
  over 200 ms. Drawn by the DOM (an SVG traced round its measured size before its first paint), Android and SwiftUI.
- Android: `.overlay(view, alignment)` on a node (`VStack { … }.overlay(…)`) is drawn (`BloomOverlay`, as on a view value) instead
  of being reported as having no `bloomOverlay`.
- `ResizeHandle` takes `.frame` (the room between its panes), and the DOM and Kotlin backends draw it and its `.onResizeStart`,
  `.onResizeEnd` and `.onNudge` (B0960 and the Compose backend's report are gone for it).
- `.accessory` on a `TopToolbar` takes views (`.accessory { Tabs($tab) { … } }`), as `.toolbar` does, and the DOM and Kotlin backends
  lower it (it was B0960 on the web and unsupported on Android).
- `import lazy { PostInsightsSheet } from "Insights"`: a view of another module, named by its module (as `import Insights` names it), is
  imported lazily from the file that declares it public, as a lazy import of a sibling file is; a name the module does not declare public
  is B0611. A root's sheets and dialogs leave the first page's chunk on the web; Kotlin and Swift draw them at once, as every lazy view.
- `@Lenient` on a `Codable` field reads what it can of a loose API: a list keeps the items that decode (`Array.decodeLenient`), a
  `T?` is `none` and a `T = d` is `d` where the value is absent, `null` or of another shape, instead of failing the whole value.
- Bloom's words add "Something went wrong" (`.failed`), "No results" (`.noResults`) and "Load more" (`.loadMore`).
- `.liveRoom` and `.liveRoomFill` are names of Bloom's icon set (`LiveRoomIcon`, `LiveRoomFillIcon`), so `bloom check` takes them and
  Android draws them (`Icons.liveRoom`).
- `MediaRender` (standard library): pictures and videos made on the device from what an app draws, as a story or a reel editor
  makes them. `SnapshotView(snapshot:)` records its content's drawing and `ViewSnapshot.image(width:height:)` replays it as a PNG of
  that size (words and paths drawn sharp at it; Compose's `GraphicsLayer` on Android). `Filtered(matrix:)` draws its content through
  a `ColorMatrix` on the GPU (a layer whose paint carries the matrix on Android, a video's picture too; an SVG `feColorMatrix` on the web), with
  `saturation`, `brightness`, `contrast`, `channels`, `warmth`, `sepia`, `then` and `mixed` to build one. `Placed(layout:)` moves,
  sizes and turns its content as a `MediaLayout` says, the same placement `MediaRender.compose` bakes: the ground's gradient, the
  picture or video placed and filtered, and an overlay PNG over it, written as a JPEG (Android's `Canvas`) or an H.264 MP4 encoded
  on the device by Media3's Transformer with one GL pass, its sound kept. `MediaRender.boomerang` makes a short video play forwards
  and backwards (its frames decoded and encoded again with `MediaCodec`), `MediaRender.join` plays clips one after another, each cut
  and at its own speed, and `MediaRender.probe` reads a picture's or a video's size, the colours of its top and its foot and a still.
  Android links Media3's transformer and effect only in an app that uses the module; the web draws the views and makes no file.
- `MediaRender.transcode(_:maxShortSide:bitrate:onProgress:)` (standard library): a picked video encoded again for an upload (an
  app's upload quality), its short side scaled down to at most `maxShortSide` (never up, its aspect kept, its sides even) and at about
  `bitrate` bits a second, its sound kept. Android exports it with Media3's Transformer (H.264 and AAC in an MP4, a `Presentation`
  sizing it only when it shrinks); the web plays it once into a canvas of its new size and records it with `MediaRecorder` at that
  bitrate (an MP4 where the browser records one, else a WebM), so it takes as long as the video lasts. None where the platform
  cannot encode it (iOS for now), and the caller sends the original.
- `Mutation(reconcile:, rollback:)`: an item the client draws before the server has it (`optimistic:`, a post just written under a
  client's id) is replaced by the server's answer when the call succeeds (`reconcile: { cache, output, input in … }`, in the same
  turn as the call's end), and a failed call leaves what `rollback: { cache, error, input in … }` says (the item kept, marked to
  retry) instead of restoring every key it wrote, so an optimistic item never silently vanishes. Without them a mutation is as
  before.
- B0424: in a package that builds for Android or iOS, an argument their backends read as written (a node's options record, such as `AiChatShell(content, { … })`, `Sparkline(values, { … })` or `AgentAvatar({ … })`; a gradient's `colors:`; a dialog's `.buttons([…])`, a phone input's `.countries([…])`, a date picker's or a video's `.labels({ … })`) given as a value is an error on every platform `bloom check` checks, the web's too. It failed only the app's Android build before, so a push that passed `bloom check --platform web` broke the APK. A package that builds for the web alone takes the value.
- A native module ships prebuilt libraries: `android/jniLibs/<abi>/*.so` goes to the Android application's
  `src/main/jniLibs` (packed per ABI into the APK and the bundle), and `ios/<Lib>.xcframework` becomes a binary target
  of the iOS package that each importing module links. `bloom dev web` serves `.wasm` as `application/wasm`, so a
  binding module's WebAssembly asset loads with `instantiateStreaming`.
- `Notifications` in the standard library: push notifications. `Notifications.pushToken() async -> PushToken?` (`value` and its
  `service`, `.fcm`, `.apns` or `.webpush`), `onPushTokenChange { token in … }` for each new token, `onOpen { data in … }` with the
  data of each notification the person taps (the one that started the app too, kept for the first observer), and `setBadge(_:)`.
  Android runs Firebase Cloud Messaging (`com.google.firebase:firebase-messaging`, linked only into an app that names the module,
  which also declares POST_NOTIFICATIONS, FCM's service, the `default` channel and the monochrome icon as the small icon); a
  notification that arrives while the app is in front is shown as FCM shows the others. The web has no token yet and sets the
  icon's number with the Badging API; iOS has none yet.
- `app.googleServices` in `bloom.json`: Android's `google-services.json`. The build writes the client of the app's id (and of
  `<id>.dev` for a development build) as the resources Firebase starts from, with no Google services plugin: a file that is not
  there, or has no client for the id, builds the app without Firebase, and it has no push token.
- One spacing scale for every padding, stack spacing, gap, inset and corner: the 4-point steps gain the half-steps `xsPlus` (6), `smPlus` (10) and `mdPlus` (14), on `space` and `corner` alike, and `spec.steps` names the modifiers that take only a step. A number written there (`.padding(.horizontal, "13")`, `.corner("15")`) is B0511, which names the nearest step and rewrites to it (`bloom fmt --fix-only`); a bare number is B0502 with the same fix. A computed number and an app's `defineTokens` name still go. Android's `Space` and `Corner` are generated from the spec (`Scale.generated.kt`, with `concentric`), as the web's and iOS's scales are; iOS gains `Scale.concentric` and the web `concentric`, one rule for nested corners (the outer corner less the padding, a pill staying a pill). BloomUI's own numbers are steps now (UsageCard's column geometry is its own tokens; PowerSelector's 30 and 28 are `3xl` and `2xl`). Docs: [the spacing scale](docs/spacing-scale.mdx).
- `formatted(percent: true)`: a `Double` as a fraction in the locale's percent, Swift's `.percent` (`0.123` with `fractionDigits: 0...1`
  is "12.3%" in English, "12,3 %" in Spanish, French and German, with the no-break space), and an `Int` as that many percent (`50` is
  "50%"). The same on the web (`Intl.NumberFormat` style "percent"), Android (ICU's percent instance) and iOS (`FormatStyle.percent`).
  Number formats are now built once per locale, digits and style on the web and Android, and Android rounds halves away from zero, as
  the web and iOS do (2.5 was "2").
- `PhotoLibrary.save(_:name:mimeType:)`: a picture or a video the app made saved into the device's photos (Android 10 and later, in an
  album named after the app, no permission asked), or downloaded on the web.
- `MediaRender.join(_:music:)`: a song (`MediaMusic`: its file or address, its start and its length) laid under the joined clip in
  place of its own sound, a second sequence of Media3's composition.
- `choose(…, destructiveConfirm:)`: the first answer in the destructive colour (Instagram's "Discard" first), on Android, iOS and the
  web, where Enter then never takes it.
- BloomSocial's viewer shows a picture's or a video's caption (its `text`) at the card's foot over a shade, two lines at most
  (`storyCaption`).
- `BottomSheet` takes `.onDismissed` (the dialog's), and the Kotlin and SwiftUI backends emit it on a `Dialog` and a `.sheet`'s
  `BottomSheet` (`BloomDialog(onDismissed:)`, `BloomSheet(onDismissed:)`, `bloomDetachedSheet(onDismissed:)`) where Kotlin reported
  it on a `Dialog` and both refused it on a `BottomSheet`.
- `SecretVault` in the standard library: bytes kept secret on the device, asynchronous and never readable at rest, beside
  `SecureStore` (which keeps its meaning: synchronous strings, `localStorage` on the web). `SecretVault(name:)` with
  `put(_:for:policy:)`, `get(_:) -> [Int]?`, `delete(_:)`, `wipe()` (every key and the vault's wrapping key) and `keys()`, all
  `async throws` with `SecretVaultError` (`.unavailable`, `.unreadable`, `.invalidValue`, `.failed`), and `SecretPolicy`
  (`.thisDeviceOnly`, the default). The web keeps each vault's values in IndexedDB sealed with AES-256-GCM under a
  non-extractable `CryptoKey` (stored by structured clone, never exported; a fresh IV per value, the vault's and the key's names
  bound as additional data), asks for persistent storage on the first write and never writes Web Storage; it stops export and
  disk reading, not a script of the same origin. Android seals under an AndroidKeyStore AES-256-GCM key per vault (StrongBox where
  present, usable while locked for background push, no user authentication) into `noBackupFilesDir`, off the main thread. iOS
  writes Keychain generic passwords `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, never synchronizable. `bloom test` runs
  the web's sealing over memory.
- `App(shareTarget: ShareTarget(path:types:))` (`"shareTarget"` in `bloom.json`): the app is offered in the system's share menu.
  On Android the manifest takes `ACTION_SEND` of its types and `ACTION_SEND_MULTIPLE` of its file types, and the activity opens the
  route at `path` with the share as its query (`text`, `title`, `files`, the shared files' `content:` addresses one per line, and `fileTypes`, their MIME types),
  at a cold start and while the app runs (`BloomShareTarget`). The web manifest's `share_target` sends `title`, `text` and `url` to
  the same route.
- `BottomSheet(…).keyboardAvoiding(false)`: the keyboard rises over the sheet, which keeps its height (a story editor's card stays
  put while its text tool pads the keyboard itself). Android's sheet lifted its foot by the keyboard always.
- `Sparkline(…).activeIndex($index)`: the point under the pointer, a binding the line sets (the kit's `LineChartCard` readout, for a chart that draws its own headline). The web picks the point nearest a mouse as it passes and a finger's while it is down, marks it with a hairline to the floor and a dot, and sets `none` when the pointer leaves; Android sets it while a finger drags across the line (a vertical scroll still scrolls) and marks it the same way. Mention's insights line moves its headline to the hovered day with it.
- Stories are made on the web too: BloomSocial's `STORY_CREATION` holds there (the reader's own tile carries the "+"), and
  `MediaRender` draws on the web what a browser can: `probe` reads a picture's or a video's first frame (size, top and foot colours,
  a still) and `compose` bakes a picture on a canvas (`OffscreenCanvas` where there is one) with the same placement and colour matrix
  as Android's, written as a JPEG `blob:` URL. `SnapshotView` records nothing there, and a video, a boomerang and a join give none.
- BloomSocial's `StoryAvatar(onAdd:)`: a press of the reader's own "+" adds a story even when they have one (Instagram's), the tile
  itself opening their story; `StoriesTray` gives it its `onAdd` where stories are made.
- BloomSocial's `StoryArchive(owner:items:)`: a person's story archive as Instagram's, the grid of small 9:16 cards `StoryPicker`
  draws (now `StoryCardGrid` and `StoryGridCard`, shared by both) with no check, a press opening the viewer at that story and turning
  on through the newer ones in the order they were posted (`storyArchiveReel`), with no reply field; its "…" menu is the app's.
- One line under a toolbar and its tabs: an underline `Tabs` strip's baseline is it, docked or not, and `bloom check` fails a second one
  (B0529): a box that holds the strip and rules its own foot (`.border(…, .bottom)`), or the view right under the strip ruling its
  top (`.border(…, .top)`). A row that draws the rule itself edge to edge (a card's header) sets `.separator(.none)` on its strip.
  Mention's search band drew the strip's baseline and its own 3 px under it. The toolbar contract's §9 lists it.
- `Table(…).style(.inset)`: the dashboard's flex-row table on the web and Android: its rows inset by a 12 leading gutter (the first track
  is that much wider, so every column keeps its width) that the first column is flush against, the header's fill edge to edge, a row's
  hairline after the gutter, no selection fill, a sorted column's label in the foreground and a 40 band for the empty state.
- A table's widths take points besides their tokens (`TableColumn("Plan").width(columnWidth)`, `.minWidth(…)`, and the table's own
  `.minWidth(…)`): a number the view computes, the `tableWidth` set.
- The web draws a view generic over a type (`struct DataTable<Row>: View`) as a generic TS function; one whose parameter conforms to a
  protocol is still B0960.
- Picture in picture on Android: a `Video` that allows it and says `.startsPictureInPictureAutomatically(true)` (off by default, expo-video's
  pair) floats in the system's window as the reader leaves the app while it plays with its sound, at its shape from its place on screen.
  The window draws the video alone, with play and pause and the app's `.onPreviousVideo` / `.onNextVideo` (named by `.labels(previous:
  next:)`), as many as the device shows; closing it pauses. The generated manifest declares `supportsPictureInPicture`. On iOS the same
  modifier is `canStartPictureInPictureAutomaticallyFromInline`; on the web Chromium's `autopictureinpicture`, and previous and next are
  the media session's tracks while it floats.
- On Android a tab pressed again scrolls its page back to its top first, as the web does, and only at the top runs `Tab.onReselect`.
- `VirtualList(…).onAwayFromTop { away in … }`: told `true` once the list's scroller has moved more than a point from its top and `false` once it is back, only when that changes (first when the list is drawn already away, at a restored place). A feed that holds its live updates while the person reads further down reads it (Mention's Deck columns, "Pause updates while reading"). The web reads the offset of the scroller the list is in (the window, a Deck's panel, a pane) on its scrolls; Android its lazy list's first item and offset. A list laid out in a scrolling screen's column on Android, a paging list and iOS say nothing yet.
- `VirtualList(…).floatingContent(view)`: a view over the rows, held under the screen's top toolbar whatever the scroll (and under a row the list pins there), centred, as X's and the original Mention's "N new posts" pill. It is no row: it takes no room, paints nothing of its own and does not dock the toolbar, so only the view's own surface shows. A pinned row (`.stickyIndices`) is a strip that paints the surface and docks the toolbar; a pill put there drew a bar across the screen. The web holds it on a sticky line 0 high where the rows start (`.bl-vlist-floating`, under `--bl-chrome-top` and the pinned rows' height); Android hangs it over the lazy list at the toolbar's foot, lowered by a docked sticky row, read when it is placed; iOS overlays it at the top of the list's safe area.
- `WebContent` hosts a media service's player: `permissions` takes `.autoplay` (the player a press outside it asked for plays at
  once; Android plays its media without a gesture), `.encryptedMedia` and `.pictureInPicture`, and `referrer:` is the
  `Referer` Android asks the page with (YouTube's player refuses a page asked with none; the web's frame already sends the
  page's origin). Mention's inline YouTube, Vimeo, Spotify… players.
- `MediaRender` keeps its whole contract on the web: `ViewSnapshot.image` draws a `SnapshotView`'s content as the page does (each
  element with its computed style, its pictures, canvases and video frames inlined and the page's fonts embedded, in an SVG
  `foreignObject` drawn on a canvas), and `compose` bakes a video too, played once into a canvas (ground, the video placed and filtered,
  the overlay) and recorded with its sound by `MediaRecorder`, an MP4 where the browser records one, else a WebM.
- `FileDrop(onDrop:) { content }` (standard library): files dragged from the desktop and dropped onto the content, each a
  `PickedDocument` (its `blob:` URL, name, size and type) on the web; Android and iOS draw the content as it is.
- bloom.json's `web.notFound` lists addresses a route of the app draws that are still no page (Mention's bare `/clips`, which the app sends on to a clip): the web Worker (ADR 0013) answers them 404 with `noindex`, the body still the app. Written as the file routes are (`/clips/[postId]/[mediaIndex]`); `bloom check` names a mistake in it (B0811).
- bloom.json's `web.security` gives the web Worker (ADR 0013) its security headers: `nosniff`, `X-Frame-Options: DENY`, HSTS and a `Referrer-Policy` on every answer, and on every page a Content Security Policy of the page's own origin, the sources listed per directive (`connect`, `images`, `media`, `fonts`, `scripts`, `frames`, `workers`) and the SHA-256 of each inline script of the build's own page, read once per isolate (a script the document origin merges in is never hashed). `sensitive` (an identity provider) adds `no-referrer`, `form-action 'none'`, every powerful feature off and `Cross-Origin-Resource-Policy: same-origin`; no `Cross-Origin-Opener-Policy` is sent. `bloom check` names a mistake in it (B0811), a keyword source (`'unsafe-eval'`) among them.
- `web.security` takes three more keys. `webAssembly: true` adds `'wasm-unsafe-eval'` to the pages' `script-src`, so a page that compiles an engine shipped as wasm (Allo's, in Mention's chats) runs it while JavaScript's `eval` still never does. `trustedTypes: true` adds `require-trusted-types-for 'script'` and `trusted-types bloom-structured-data`: the DOM runtime writes no markup from strings and makes one policy, for JSON-LD, which passes only JSON. `embeds` lists the addresses other sites may frame (`/embed/[id]`, written as the file routes are): their pages say `frame-ancestors *` and send no `X-Frame-Options`, every other page stays unframable. `bloom check` names a mistake in any of them (B0811).

### Changed

- The `Bloom` package a manifest depends on (`"Bloom": "3.0.0"`, `.package("Bloom", from: "3.0.0")`) is the released
  language, `@oxy.so/bloom-language`, not the React kit `@oxy.so/bloom` this repository no longer releases: `bloom new`
  writes `"Bloom": "3.0.0"`, and `bloom add Bloom` resolves the language's version. A manifest that still says `24.5.0`
  builds as before (nothing installs it); write the language's version to match.
- BloomSocial's `StoryHighlights` plays a person's highlights one after another, as Instagram's: the last story of one goes on into
  the next (the tray's cube or slide), back from the first goes to the previous one's last, a swipe turns between them, and it closes
  after the last. The app hands it every highlight's stories it has read (`reels`, reading the one in front and its neighbours:
  `storyHighlightsToRead`); `StoryViewer(waiting:)` stops on a highlight still being read and shows its skeleton until it comes.
- BloomUI's `mediaDuration` (a poster's `DurationBadge`) is the standard library's `Duration.clockText`, clamped at 0, instead of a second
  copy of the same `m:ss` / `h:mm:ss` formatting.

### Performance

- BloomUI: the Deck's views (`Deck`, its columns, each panel's controls and `deckPanelActions`) are a file of their own,
  `DeckView.bloom`, apart from its state and environment (`Deck.bloom`). A shell reads the state and the keys on every page; an app
  draws the views only in Deck mode and can load them behind `import lazy { Deck } from "Deck"`, so a page with no Deck never carries
  them.
- `bloom check` and `bloom build web` do much less repeated work per file: a package's translation catalogs are read once per run
  (each file's lowering read, converted and hashed all of them again), a target's files are filtered once per walk of the package,
  the files a check read are a hashed set (each import inserted hundreds of paths into an ordered set), imported types are matched by a
  borrowed key instead of a formatted string, each offered name is taken apart once, and import resolution asks the disk once per run
  whether a candidate file is there and what a dependency's real directory is. Mention's cold check went from 85 s to 26 s of CPU
  (53 s to 16 s on the clock) and its web build from 70 s to 30 s of CPU.
- A DOM module writes the paths of the glyphs it draws in itself (`const RiEditLine = "M…";`) rather than importing them from the
  runtime's glyph table: the bundler keeps each path with the views that draw it. Read by nearly every view, the table was split into
  the chunk every page loads with every glyph the whole app draws (Mention's shell carried 114 KB of paths; its first load is 14 KB
  smaller). A name the table does not hold is still imported.
- `bloom gen illustrations` writes each SVG's art in a file of its own, `<Name>IllustrationArt.bloom`, which the public view
  `<Name>Illustration` imports lazily and draws in a `Deferred`, Bloom's skeleton in the art's square until it is there: a web build loads
  an art the first time a view draws it, never with the page that names it (Mention's first load carried 380 KB of art before). Kotlin and
  Swift draw the art at once. Regenerate an app's illustrations to take it.
- The web runtime's colour and paint engine is typed source again (`runtime/web/src/paint-engine`, recovered from the React kit
  it was bundled from), bundled with each page instead of shipped as a hand-edited bundle (`paint-engine.generated.js`, gone).
  It answers exactly as the bundle did for every preset in both schemes and for seeds over every variant and contrast. A page
  loads less of it first: the presets' catalog (their names, families and descriptions) is not in any page, and a seed's
  solving (`.seed`, a tuned preset) is loaded when a view first asks for one (at once when the page's own colour is a seed,
  else once the first screen has settled).
- Android's and iOS's preset palettes and the Bloom colour engine's goldens are written from the same engine
  (`runtime/web/scripts/paint-engine/native.ts`), and CI fails a `*.generated.*` file changed without its generator.
- A web page no longer carries a copy of React: the paint engine (`paint-engine.generated.js`) held one, with the React kit's
  contexts, which nothing of the DOM read (10.7 KB minified, 4 KB compressed off every page, Gemies' and Mention's). A build that
  bundles a copy of React from anywhere now fails, as one that imports it did.
- A page asks for other screens once its first screen has settled: its pictures in and no file come in for a second (its data,
  often several answers one after another), not only its pictures.
- BloomSocial: a story's sticker model (their styles, states and actions, `STORY_RATIO`) is a file of its own,
  `StoryStickerModel.bloom`, with no view. `StoryModel` read it from the stickers' and the viewer's own files, so an app that only
  sets `storySharedActions` at its root loaded the story viewer, the stickers and their media with every page (Mention's shell
  7–12 KB smaller).
- BloomSocial: the stories viewer loads when a story is opened. The tray, a ring, a tile, a highlight and the archive draw it with
  `import lazy` in a `Deferred` whose placeholder is the viewer's own waiting page (`StoryViewerPlaceholder`, in
  `StoryViewerFrame.bloom` with `STORY_REACTIONS`), so a page that only shows the rings or the covers no longer loads the viewer,
  its stickers and their media (Mention's profile 596 → 581 KB).
- A web build's first load asks only for what its address draws, without waiting: the page names the chunks the entry imports and
  the root route's (`data-bloom-route`), the Worker puts the chunks of another address's route in their place (`routeChunks`, from
  the bundler's lists), and the entry waits only for the screen in front (not the root's under a pushed screen, built when Back
  uncovers it). Another address's chunks are asked for before it is opened: a link pointed at, pressed or focused at once, and the
  tab bar's, the stack's and the page's links once the page has loaded and the pictures in the window have come (each with every
  chunk it imports, `route-chunks.<hash>.json`), then the `import lazy` views. Before, every screen of the app (~200 chunks on
  mention.org) was asked for at the first idle moment, taking the bandwidth of the first screen's pictures.
- The page paints before its stylesheet has loaded: its colours, fonts and the roots' rules are in its head
  (`<style id="bloom-first-paint">`), the stylesheet is asked for without holding the paint (`rel="preload"`), and the entry turns
  it on and draws once it has loaded. The display face's cuts are asked for behind the code (`fetchpriority="low"`).
- A minified chunk that reads a compiler temp (`$t1`) no scope declares fails the build, and a test loads every chunk of a routed
  build alone in a fresh page (#1769's class of bug).
- The page paints the app's colour in more than its background and text before any script runs: a preset's card, muted text,
  border and accent (`App(colorPreset:)`, `vars` of the head's prepaint) on a first visit, and the page's own as the runtime saved
  them on the next, so a server's first frame is drawn in the colour the app then shows.
- The web's first paint keeps its pictures and videos in order: an `Image` or a video's poster at the address the page
  preloads (`<link rel="preload" as="image">`, a document origin's LCP hint) loads eagerly with `fetchpriority="high"`
  instead of lazily, so the preload is the request it uses; a video that plays on its own (`.autoplay()`) starts only
  once the page's first load is done and the browser is idle, never competing with the first screen (mention.org's
  feed downloaded a 9 MB file with it, LCP 9–12 s on Lighthouse mobile); and for a reader who saves data (Save-Data,
  `prefers-reduced-data`, a 2G connection) a video does not start on its own and a paging list's warm player loads
  nothing ahead: its poster stays until they play it.
- A web build's strings are split by the chunks that show them: the page's first load asks only for the strings its shell names or
  builds (and every key no chunk names, so none is ever missing), and each other chunk brings its own, a part per chunk and locale that
  the chunk waits for before it runs (`await globalThis.__bloomStrings?.(…)`), so a view never draws a key. The page's head asks for the
  parts of the route's chunks with the page; a route asked for before it is opened brings its strings too; a language chosen later
  loads the strings of every chunk shown before it changes. Mention's `en` on the first load: 327 KB (83 KB compressed) → 110 KB
  (30 KB). `bloom dev web` keeps one catalog.

### Fixed

- Android: `.shrink(.never)` in a column is nothing, as CSS's `flex-shrink: 0` (a Compose column's child already keeps its height). It was a weight, which split the room left with a growing sibling: BloomUI's Sidebar in a drawer (Mention's) gave its fixed top and foot a third of the panel each, its destinations were cut after the sixth (Activity) and its New Post and account floated under them. `.shrink(.normal)` keeps its weight.
- Android: a field that asks for no suggestions (every Search, `.autocorrect(false)`) no longer brings the keyboard back after the person put it away. Its text input interceptor was a new lambda at each composition, and Compose restarts the input session (and shows the keyboard) whenever the interceptor changes: the keyboard leaving, results arriving or a scroll recomposed the field and reopened it. The interceptor is one object; a source rule holds every interceptor of the runtime to that.
- Android: a screen's content keeps its place in the composition when its bottom toolbar hides for the keyboard and comes back. It was composed in another branch each time, anew: Mention's Search field focused itself again as the keyboard was put away (`.autoFocus()`), which raised it again, and a list there lost its scroll.
- Kotlin: `Group { … }.sheet(open, …)` presents its sheet (drawn after the group's views); it was dropped, and Oxy's account button in Mention's drawer opened nothing.
- `.safeAreaPadding(edge, .content)`: the content's safe area, as SwiftUI's. On Android the device's or the room the screen's chrome keeps over the content (the top toolbar's band, the tab bar and bottom toolbar with the content's clearance), whichever is larger, read at layout: a reel's caption and actions sit above the tab bar the reel runs under. On the web the chrome's room is already outside the content's box (the flow reserves it), so it is the device's. Android's screen foot is never less than the app's bar under the screen: an overlay bottom toolbar that pads its own foot and is shorter than the tab bar (Mention's banner, empty signed in) let the content's end fall under the bar.
- The generated Android project gives the Kotlin daemon its own heap and a deep thread stack
  (`kotlin.daemon.jvmargs=-Xmx6g -Xss8m`, Gradle's `-Xmx4g`): a whole app (Mention) no longer dies in
  kotlinc with `GC overhead limit exceeded` (it inherited Gradle's 3 GB) or a `StackOverflowError` in
  Compose's applier inference (Linux's 1 MB default stack) on CI.
- Android: a long press vibrates once. Compose's `combinedClickable` gave its own long-press haptic besides Bloom's, and ignored `.haptics(false)`; every `combinedClickable` of the runtime turns Compose's off, so the one vibration is Bloom's, behind the scope. `PressAnchor`, written on every press and read nowhere, is gone.
- iOS: `Video` compiles again: the picture-in-picture window's next action and the up-next card were two stored properties named `nextVideo`.
- Android: every presented window (the media viewer, sheets, dialogs and their panels, `Dialogs`' alerts, the fullscreen video, the
  keyboard overlay) is edge to edge through one implementation, `PresentationWindow`: it covers the display, its backdrop goes on
  under the status bar, the camera cutout and the navigation bar, the bars are transparent and their glyphs follow the backdrop (light
  over the media viewer), and the app's own glyphs are back when it closes. A dialog window is floating, so without drawing the bars'
  backgrounds the system painted both bars solid black over the media viewer (Mention). A source rule holds every window the runtime
  opens to `PresentationWindow`, and `PresentationWindowTest` checks it on a device.
- `MediaRender.boomerang` turns a recording's frames upright when they are read as stored (a phone held upright records them on their
  side, with a turn in the file): frames read by index came unturned.
- A web build's page loads itself again once when its entry or a chunk of it fails to load before anything is drawn (an entry a
  cache kept asking for a chunk of a release the server no longer has: an old service worker's, a tab open across a release),
  and says "The app could not start" only when it fails again at that address. A picture, a font or a stylesheet that fails to
  load no longer counts as the app failing (it wrote the line over a page that then drew), nor does a script's error once the
  app has drawn; the catalog the head asks for no longer counts as an unhandled rejection when it fails (the app draws without it).
- Web: a `.task` or an `.onChange` on the view of a branch of the body (`if`, `else if`, `else`, `if let`, a `switch` case) runs while that branch is drawn and stops with it; the web's code dropped it without a word (Compose and SwiftUI ran it). The checker takes them at every branch of a root `if` or `switch` (an `else if` or an `if` whose test called something was B0431 before). A test walks each hook through each branch position on the web, Compose and SwiftUI, and holds a `.task` in a `for` row or inside a container to B0431.
- The duration scale's token type is `DurationToken` (`.fast`, `"250"`): `Duration` is the standard library's time span, which the name always meant, so a value of the scale could not be named and `.delay(d)`, `.crossFade(d)`, `.openDelay(d)` and the others took no variable. `DurationToken` is `Tokens.Duration` on SwiftUI.
- Android: a token of a parameter Kotlin had no class for (`.ring(.primary, .hairline)`, a table's or a column's `.minWidth`) is read from its token set's class; it named a `Tokens` nothing declares and kotlinc refused the app. A colour `.background(.card, .center)` is the colour (its alignment places nothing in a fill; it was written as the fill's corner). A generic node's signature (`fun <T> Option(`) is read too, so a parameter it does not take (`Option(…).foreground(…)`) is reported instead of written. The token-argument golden has no list of cases kotlinc may refuse any more: every case it walks compiles.
- SwiftUI: `.presentationDetents` is reported (`bloom check --platform ios` fails) until a sheet's resting heights are drawn on iOS; it was ignored.
- `compact()` on Android shows at most one decimal, as the web and iOS do: ICU's default of two significant digits wrote 15,500 as "16K"
  where the other hosts wrote "15.5K".
- A Deck's columns no longer flicker when they are reordered. The DOM runtime's keyed lists (`for … { }.id(…)`) move the fewest rows a new
  order needs, each in place where the browser can (`Node.moveBefore`): a moved row keeps its scroll, its focus, its playing media and its
  style, and nothing in it is drawn again. Before, the rows were taken out and put back, so every reordered Deck panel played its CSS entry
  (`@starting-style`) and narrowed to nothing and grew back on each drop; a panel now comes in from nothing only when it is new. A removed
  panel's closing picture stays in its own place instead of at the row's start.
- One reorder gesture for Bloom's lists, `reorder.ts` on the web and `Reorder.kt` on Android: the carried item follows the pointer, the
  others make way once, it lands in its slot and the new order is handed over once, on drop; a key commits at once and the moved items
  glide to their places. `DeckHandle` runs it on both platforms (Android's grip now carries the panel and the others make way), and
  `SortableChipRow`'s chips glide to their new places with it.
- `DeckState`'s new panel ids start past every id it started with or holds (`deck-4` after the defaults `deck-1` to `deck-3`), never `deck-0`.
- On the web a `for` row that is an `if … else` (or an `else if` chain) with an `.id(…)` on each arm is kept by that id, picked by the
  same test: the key was read only from a row that is one view, so such a row was kept by its item, and an item that is a value (a
  struct) is a new one after each edit. Every edit made the row again, with fresh `@State` and a new field: Mention's composer, whose
  box is such a row, put the caret back at the start after each key typed, so "hola" came out "aloh".
- The DOM runtime writes no markup from strings: a tab item's icon and the Deck's grip are built with the DOM (`pathSvg`), not `innerHTML`, so a page that requires Trusted Types (`require-trusted-types-for 'script'`) draws them. A guard test fails a runtime source that hands a string to an HTML or code sink (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `DOMParser`, `createContextualFragment`, `srcdoc`, `eval`, `new Function`).
- Structured data (`.documentStructuredData`) on a page that requires Trusted Types: its JSON-LD goes through the runtime's own policy, `bloom-structured-data`, which passes only what parses as JSON, so the page no longer stops with "requires 'TrustedScript' assignment" (measured in Chrome on a Pixel); what is not JSON is left out.
- On the web a `@State`'s initial value is read once, when its view is made, as SwiftUI reads it, never by the computation building the
  view: a prop the initial value named subscribed that computation, so a change of the prop made the whole view again, with fresh state
  and its `.task`s run again. The stories viewer opened from a profile's ring hung the page and ran it out of memory that way: its task
  marked the item seen, the seen mark changed the ring's person, which `@State var page = storyStart(users, start)` read through
  `start`, and the viewer was made again without end. The initial value is emitted inside `untrack`, unless it is a literal.
- The web Worker answers a page whose document origin refuses it (a limiter's 429, a 401, a challenge's 403, a document
  that does not parse) with a 503, `Cache-Control: no-store`, the origin's `Retry-After` (else 30) and `noindex`, never
  the build's empty page with a 200, which search engines read as the page. A page the edge keeps outlives its lifetime
  within the origin's `stale-if-error`, served only while the origin fails (`X-Bloom-Edge-Cache: error`), so a release
  of the origin or a limiter shows readers and crawlers the last page instead of a 503.
- The web Worker no longer marks a page's server `<title>` with `data-bloom-static-title`: the app's own title travels in the
  build's entry (`__bloomApp.title`), and the served title is the server's alone.
- On Android the front camera's video is mirrored as its preview and its photos are (CameraX's `MIRROR_MODE_ON_FRONT_ONLY`): a
  recording, a clip's part and a boomerang came out flipped against what the person saw.
- Web: `if let a = x, let b = y` where a later clause binds a `View?` (read once into a temp) declares that temp beside the
  condition chain, where the arm reads it. It was declared inside the function the clause was evaluated in, so the arm's
  temp was out of scope: Allo's `alloChannelsToolbar` (`if let lead = leading, let end = trailing`) threw `$t1 is not defined`
  on mention.org (the Chat pages' toolbars).
- iOS: `VideoPlayer.keepAlive(true, onSuperseded:)` keeps a player as the DOM's and Android's pools do: another player starting
  never pauses it (it is told it was superseded when that one starts with its sound; a muted preview takes nothing), a view of
  it that scrolls away or whose screen is covered leaves it playing and its lock-screen controls, and a kept player paused in
  the dock stays paused as its page shows it again.
- iOS: the back swipe works as Android's Back and the web's history back: a pushed screen follows it whether or not it draws the
  system's back button, a screen's own `.onBack` runs once the swipe is let go, a `sheets:` route is the system's sheet (its drag
  down closes it), and a screen opened with `present(route)` that leaves any way but `complete` (the swipe, the drag, `dismiss()`,
  a replace) answers with `none`; `canDismiss()` is whether Back has somewhere to go (the sheet, a pushed screen, a tab other than
  the first) and `dismiss()` on another tab goes to the first.
- iOS: `KeyboardOverlay`'s controls are in the accessibility tree: VoiceOver and XCUITest found none of them. Its panel's controller took the whole `EnvironmentValues` of the island it was written in (`.environment(\.self, …)`), which carries that hosting controller's own SwiftUI state, and a hosting controller given another one's draws its views but exposes no accessibility elements (measured on the simulator: a hosted button is found without the copy and not with it). It now takes the scheme, the locale, calendar and time zone, the layout direction, the type size and font, and Bloom's theme and control values. The panel also goes beside the window's hosting view instead of inside it (UIKit: "Adding 'UIView' as a subview of UIHostingController.view is not supported"), as no child of that controller (UIKit's hierarchy check raises for a child whose view is outside its parent's). The simulator's `testAccessoryFromClippedIslandKeepsEditingInTheSameWindow` failed on every run for this.
- On Android a generic class's static function takes the class's type parameters (`fun <Input, Output> Mutation__make(…)`), and a
  class built with a trailing closure passes it by its `init` parameter's name (`Mutation(failure = …, perform = { … })`): both failed
  kotlinc, so the standard library's `Data` (every `@Query`, `Mutation` and `QueryContent`) did not compile in an Android app.
- Android: a colour at a named opacity (`"error/half"`, `"card/transparent"`) is drawn at that opacity: only numbers were read, and a
  name drew the colour opaque. A ZStack's `.alignment("bottom")` written as a string is the runtime's `Align`, as `.alignment(.bottom)`
  is (it named a class the runtime does not have).
- On Android the standard library's data module (Data.bloom) compiles into an app that reads a `@Query`, a `@PagedQuery` or makes a
  `Mutation`: its view hooks are Compose's (DataHooks.kt, one reader per call site, subscribed while composed) and its reads with no view
  (`observeKeyedQuery`, `QueryObservation`) and `QueryCache.configure` are the Kotlin runtime's, a `@Model`'s `Codable` coder writes its
  records to the device's copy, and `nextPage` gets the page params as on the web. The Kotlin emitter writes what the module needed: a
  generic `typealias`'s type parameters, a generic struct's `init` value type (`QuerySpec<T>`), a class member lowered from the checker
  (`callAsFunction`) without its class's type parameters again, methods told apart by their labels (`invalidate(exactly:)`), a
  constrained extension of a generic type (`extension Paged where T: PageOfItems`) as Kotlin extensions with its bounds, a `switch` over
  a value narrowed present, a hook calling a hook as `@Composable`, and the standard library's `toast` from BloomUI's package.
  compile-apps.sh's UIBench reads a keyed query, makes a `Mutation` and draws `QueryContent`, so kotlinc holds all of it.
- Kotlin: `@State private var id = UniqueID()` compiles. Kotlin's `UniqueID` is a value class of its string with no other constructor, and the emitter wrote `UniqueID()`: the state is now `UniqueID(bloomUniqueId())`, the runtime's fresh identity (`b` and a counter, as the web's `$uniqueId()`), made once by the state's `remember`. Mention's feed rows (their thread hover) stopped every push's Android check.
- Kotlin: a `var` of an alias of a dictionary or an array that is written in place (`typealias Params = [String: String]`, then `var out: Params = [:]` and `out[key] = v`) is the alias's type in its mutable form (`MutableMap<String, String>`), as `[String: String]` written out already was. It was the alias, whose Kotlin `typealias` is the read-only `Map`, and kotlinc refused the write (Mention's `/compose` intent).
- Web: `import lazy` of a view in a file written for one platform (`Shortcuts.web.bloom`), by its module (`from "Shortcuts"`) or as a
  sibling (`from "./Card"`, which found only `Card.bloom` before), loads the module the build writes for it (`Shortcuts.bloom`). It
  named the platform's file, which the web bundle has no module for, so the build failed ("Could not resolve").
- Android and SwiftUI: a sheet's `.sizing` (`fullScreen` too), `.material`, `.dragIndicator` and `.glassTransition` take any condition between their tokens, as the web does (`.sizing(open ? .content : (creating ? .fullScreen : .fill))`, nested or in parentheses): the runtime's argument of that condition. They took only a written token (Android's `.sizing` also a choice of fill and content since the last release, SwiftUI's nothing), so the next such modifier would have stopped an app's Android check as Mention's "Add to highlight" sheet did. A written token is emitted as before.
- Android: a sheet's `.sizing(cond ? .fill : .content)` (either way round) fills its room while the condition holds, as the web
  already drew it; it failed the Android build ("a native sheet sizing other than fill, content or fullScreen"), which stopped
  Mention's APK at its "Add to highlight" sheet.
- A web page never shows a reader a server's page of the app: an origin's first frame (ADR 0013's `body`) is for crawlers and
  readers without JavaScript only. The Worker no longer asks for one to show (`X-Bloom-First-Frame` is gone), wraps the origin's
  `body` in `<div data-bloom-origin-frame>` hidden from every browser that runs scripts (a `<noscript>` style shows it to one that
  runs none), and the runtime no longer holds a frame over the app. On mention.org the owner saw a simplified, SEO version of
  Mention before the app.
- A size of an Oxy picture (`https://cloud.oxy.so/<id>?variant=w640`) that does not load is loaded as the picture itself (the same
  address without `variant`), on the web (one listener for every `<img>` the runtime draws) and on Android (`ImagePipeline`): an
  image whose sizes answered 404 drew nothing while its original loaded.
- On the web a `Picker` whose options are written in a `for` over the screen's data (`Picker($status) { for o in options { Option(o.value,
  o.label) } }`) shows the chosen one and lists them, and follows the list when it changes, under a `.disabled(…)` too: it read only the
  options written out one by one, so its pill stayed empty and its list had nothing to choose.
- A page served with its document origin's `lang` (a Spanish post's page) keeps that language on `<html>` while it is
  at that address: the Worker marks it `data-bloom-lang="server"`, and the web runtime no longer replaces it with the
  app's locale (search engines render the page and read the root's `lang`; it said the app's `en` on every page). A
  view's `.documentLanguage` is held under it like the server's other head tags, and once the page goes to another
  address the app's language (or the view's claim) is the page's again. The direction stays the app's.
- Android: `Sparkline(…).activeIndex($index)` compiles: the binding is a Kotlin `Long?` (a Bloom `Int`), not an `Int?`, so an app's
  `@State private var hovered: Int?` bound to it no longer fails `compileReleaseKotlin` (Mention's insights line).
- File routes: two `_tabs.bloom` in sibling groups of one folder (`@[username]/(tabs)/` and `@[username]/(connections)/`) are two screens. A group adds no segment, so both wrote the same `@tab("/@:username")` and the stack took a move from one to the other for a tab change: going from a profile to its followers kept the profile's tabs view, which has no tab for followers, and drew an empty screen (Mention's web). Each of them now keeps its groups in its `@tab` (`/@:username/(connections)`); a lone tabs folder keeps its bare address.
- An alias of an app's token table (`public let liveRoomTokens = liveTokens`) compiles on Android: Kotlin reaches a table's nested
  objects through its name only, so the alias was `val alias = table` and every `alias.color.live` failed to build; it is now an
  object of its own whose scales are the table's (`val color = liveTokens.color`), and the emitter reads it as a table.
- Android: every token type is a Kotlin type. A value of one (`let sizing: SheetSizing`, `@State var placement: DialogPlacement`, a parameter) named a class nothing declared, or the alias of one (`Padding`); now it is what the runtime's token object holds (`Space.md` a `Dp`, `Font.body` a `TextStyle`, `Motion.fade` an `Animation`), the runtime's own class (`ControlSize`, `SheetMaterial`), or a class of the token's spec string that `TokenTypes.kt` (written into each Android project from the spec) declares for each set the runtime has none for (in `so.oxy.bloom.tokens`, always named in full, so it never meets an app's or BloomUI's own type of the same name). A written token of such a set is that class's value.
- Every token argument of every modifier takes a value of its type, on Android and SwiftUI as on the web: a sheet's `.sizing`, `.material`, `.dragIndicator` and `.glassTransition`, a popover's `.side` (which a value made it drop silently), `.flex`, `.shrink`, `.textShadow`, `.safeAreaPadding`'s edge and area, `Shape(…).stroke`'s width, `.safeAreaInset`'s edge, a dialog's `.presentAt`, `.borderStyle`, `.role`, `.zIndex`, `.opacity`, `.rotation`, an avatar's `.shape`, an `AvatarGroup`'s `.layout`, and every argument read as the parameter's runtime type (a generated token's value is mapped to it token by token). `.presentationDetents` takes a `[PresentationDetent]` value, and a value among written detents. A conformance test walks every modifier of the spec with a value of each token parameter's type on the DOM, Kotlin and SwiftUI, and its golden is compiled by kotlinc.
- Android: a modifier whose runtime function does not exist, or a node parameter the runtime's node does not take, is reported (`bloom check --platform android` fails on it) instead of written as a call kotlinc refused in the app's build.
- An async closure assigned through a type's static member (`Session.shared.beforeSignOut = { await leave() }`) is checked against the place's type, so on Android it is the `suspend` function the place holds; it compiled as a task fired in a view's scope (`scope.launch`), which a class has not.
- Android: `.flex(.one)` (the token `"1"` by its Swift name) grows, as `.flex("1")` does.
- Web: an assignment to a field of the object a type's static member holds (`MentionSession.shared.beforeSignOut = …`, `StoryCamera.shared.open = on`, and through a static computed property, `Sheet.shared.open = true`) is written; the web's code dropped it without a word (Android and SwiftUI wrote it). An `@Observable` class's field is set through its store. An assignment the web's emitter has no write for is an error (B0962), never dropped.
- Android: a static property's value or getter that reads a sibling static bare (`static var shared: Sheet { held }`, Swift's implicit `Self.`) reads the type's own (`Sheet__held`); it named an unresolved `held`.
- The web Worker (ADR 0013) keeps a page in the edge cache under the host it answers, never under `web.documents.host` when it answers another: a beta (`beta.mention.org`) wrote its copies as `https://mention.org/<path>`, in the zone's one cache, where production's pages and cache rules read. Production's key is still the public address its purges name; a beta's copy lives 60 s at most, as no purge reaches it.
- On the web `SnapshotView`, `Filtered`, `Placed` and `FileDrop` decorate their content's own element (its recording, its filter, its
  transform, its drop listeners) instead of wrapping it: a wrapper took the content out of its parent's layout, so a full-size view
  inside one (a story editor's column) shrank to its content and the editor's card to nothing.

## 2.0.0

### Breaking

- `import BloomData`, `.package("BloomData", …)` and `import { … } from "bloom/data"` are gone: they named the deleted
  `@oxy.so/bloom-data` package. The data layer (`@Model`, `@Query`, keyed queries) is the standard library's `Data.bloom`,
  seen with no import. No app used them.
- The TypeScript emitter keeps nothing of the React target. A Bloom view handed where TS takes a React element (it crossed
  as `toElement(view)`), a function's `@State var` (a hook's `useState`), React's `lazy`, and a TS component, a `Screen`,
  `Deferred` or `Redirect` built outside a view are B0961 on the web; a function's `UniqueID()` is the DOM's `$uniqueId()`.
  A hook function (`func useX`) is a plain function: no `react/compiler-runtime` cache. No app used any of them.
- A `.d.bloom.ts` declares a view as the DOM runtime's function, `(props: P) => Node` (a modifier `(content: Node) => Node`,
  a screen the same), importing `Node` and `Value` from `@oxy.so/bloom-language/dom`; never `ComposedView`, `toElement` or
  React's `ComponentType`.
- The `react` target is gone: the web is the DOM renderer, Android and iOS the standalone application. `--renderer react`, `--target react-native`, `--with-expo`, `bloom init --adopt`, the Metro adapter (`./metro`, `./metro-transformer`) and the manifest's `adopt:`, `stopgaps:` and `reactNativeFromSource:` are removed; a TS component or hook in a view is B0961 in a web build. `--renderer dom` and `--target native` are still accepted. The package lives in `compiler/` of the repository.
- There is no clear glass (ADR 0015): `clear` and `.dimmed()` are an error, `there is no clear glass`, whose help says to write `.glass()`
  or `.glass(regular.tint(…))` (every glass is tinted and blurred and takes the colour of what is under it). `glassMaterial` is
  `regular` alone and the glass value's methods are `.tint()` and `.interactive()`. Android's `GlassMaterial` and `GlassValue.clear` and
  `.dimmed()`, and iOS's `BloomGlassKind.clear` and `dimmed:`, are gone. No app used them.
- New Bloom web apps use the DOM renderer for `bloom build web` and `bloom run web`. Both commands use the package's .bloom entry point and build without installing React Native, Metro or Expo. Apps that declare an Expo host retain their existing build, and library builds can choose their renderer explicitly.

### Added

- Android: `AgentAvatar` takes a character built from parts (`shape`, `eyes`, `eyewear`, `eyeSpacing`, a preset that may be
  none) and `.mood(…)`: a look that is a packed preset's own draws that preset (`AgentAvatarPresets.looks`, written by
  `bake.ts`). Another look, eyes spaced their own way and the mood have no frames on Kotlin yet (the DOM draws them live): the
  box stays empty and the character is drawn without its mood.
- `.bottomToolbar(view, { keyboard: "follow", keyboardGap: 8 })`: the bar keeps a gap (8 points by default) from the keyboard it follows, on the native hosts.
- Android: `Checkbox` is a node of the Kotlin backend (label, `.description`, `.size`, `.tint`, `.indeterminate()`, `.readOnly()`).
- Android draws `Command` and `Kbd` as the DOM does (`Command.kt`, `Kbd.kt`). The palette is Bloom's dialog (a phone's sheet,
  560 wide at most) with the 52 search row over a scrolling list of its groups and commands: an icon, the label over its
  `.subtitle`, the `.shortcut`'s hint, a `.disabled` command shown at half and skipped. Typing hides what does not match (the
  label, the subtitle and the `.keywords`, or the app's `.filter`; `.query` hands the text over) and the groups left empty,
  starting over each time it opens; the group titles and the empty line are decided in the first frame. A press closes the
  palette and runs the command once it has; the keyboard's search key runs the first command shown. `Kbd` draws a pill for
  each chord of the text, `then` between the steps of a sequence, `.size(.sm)` a rung smaller. Before, a build that used them
  stopped at an uncovered node.
- Android: `ContextMenu(view, Item(…), …)` is a node of the Kotlin backend: a long press on the view opens its rows as the glass menu, growing out of the press.
- Android: `Dialog(content).presented($open)` is `BloomDialog`, which a phone presents from the bottom as the `.sheet` does,
  with its `.title` (heading its body), `.label`, `.padding`, `.frame(maxWidth:)`, `.maxHeightRatio`, `.scrollable()` and `.dismissOnBackdrop(false)`
  (`BloomSheet` takes the last three too). A view held as a value presents a sheet (`content.sheet(open, { … })`) as a node does,
  and a sheet's content may be any view (`{ AskAliaSheet() }`), as the DOM's: a `BottomSheet` there is only where its own
  options are written.
- `Menu(…).menuWidth(361)`: the panel's own width in points (the native hosts' glass menu and the DOM's panel take it). The host's glass menu draws Bloom's web measures (16 semibold titles, rows of 46, a 24 corner).
- Android: the glyphs `.fileCopy` and `.checkboxBlankCircle` are in the runtime's set (they were `Unresolved reference`).
- Two glyphs for a gemie's chat toolbar: `.phone` (the outlined handset, Remix `phone-line`; `.phoneFill` stays the end-call handset) and `.moreVertical` (the vertical three dots, Remix `more-2-line`: an alias, since Remix names it `more-2`) on the Kotlin and Swift glyph sets; the DOM already imports the same Remix components.
- Android islands can place existing host views in a compiled layout through `BloomHostedSlot`. The Kotlin backend can emit typed layout modules, including grouped setting rows with leading views and trailing values.
- An embedded Android island can report its natural Compose height at the width assigned by its parent. Set `measureContent` and handle `onIslandContentSizeChange` to lay out a panel inside a scrolling page, including after text size and available width change.
- Grouped settings rows on Android respect line limits and move a trailing control below its label when the text needs more room.
- Android: a node's own modifier in a `.when(…)` variant (`v.font("48")`, a stack's `v.spacing(.none)`) is the node's argument
  while its condition holds, the last variant that holds deciding. A text's `.font(…)`s are one style: its size or role and
  its face (`.font(.display)`, `.mono`), as the DOM's font size and family are two properties, where two `font =` arguments
  did not compile. A size the spec names by its number (`.font("48")`, `.leading("48px")`) is that size (`fontOfSize`,
  `leadingOf`), so no table has to list it.
- Android renders a settings row’s bound single-choice field and opens its choices in a Bloom sheet. A view passed as a row's trailing control is drawn inside the row.
- `BottomSheet(…).bleed()`, `.presentationCornerRadius(40)` and `.presentationBackground(.card)`: a sheet that is a panel across the whole width and to the edges, with its own corner and fill (Kotlin; with `.dragIndicator(.hidden)` for no handle).
- Android: `.when(.hovered)` and `.when(.focused)` hold while a pointer is over the view or a key's focus is on it: the chain
  is drawn in `bloomViewStates`, which follows the states outside it, and each variant applies in its place in the chain.
  `.when(.dark)` and `.when(.light)` read the scheme the view is drawn in (`LocalDark`).
  `.ring(color, width)` is drawn (`bloomRing`): a ring round the box that takes no room, in its corner's shape, as the DOM's
  box shadow.
- Android's `SuggestionList` takes the DOM's options: with no rows it says "Searching…" while `loading` and "No results" once done
  with `showEmpty` (`loadingLabel` and `emptyLabel` in the app's words), caps its height at `maxHeight` (232 by default), is named by
  `label`, and draws a mention's `avatar` (a URL or an Oxy file id) in its mark instead of the initial; `onActiveIndexChange` is taken
  (a touch list has no arrows to report). A `ChatComposer`'s suggestions carry their avatars too.
- `.tabBarStyle(.glass | .bare)` on a `NavigationStack(tabs:)` chooses the style of the tab bar the native hosts draw; `bare` is Codex's bar (no capsule, no labels, a plate on the tab in front, its name floating while dragged).
- Android draws `Table` (`TableHeader`, `TableColumn`, `TableBody`, `TableRow`, `TableCell`), `Breadcrumb` and
  `BreadcrumbItem`, and `Picker` (`Table.kt`, `Breadcrumb.kt`, `Picker.kt`) as the DOM does, instead of stopping at an
  uncovered node. A table's columns are one set of tracks every row lays its cells on (a fixed `.width`, `.width(.fit)` its
  widest cell, else its `.share` of what is left at least its `.minWidth`), `.alignment` reaches a column's cells,
  `.sort(direction) { … }` makes its header a sort button with the chevron, `.emptyState` fills a 160 band, `.selected`
  and a row's press take the muted fill, `Table(…).minWidth` scrolls it sideways; the header's hairlines and fill, the
  `md`/`sm` insets and type are the DOM's. A breadcrumb leads each item with the 12 chevron (or `.separatorView`), opens
  `.link` with the app's opener, runs `.onPress` in its place, takes `.active`, `.disabled`, `.icon`, `.prefix` and
  `.size`, scrolls a long trail sideways, and with `.collapses()` folds its earliest ancestors into a `…` menu. A picker is
  the select family's pill and list (`SettingsSelect`, which gains a placeholder, disabled choices and `presented`), with
  `.placeholder`, `.size`, `.presented`, `.disabled`, `.label` and a disabled `Option`.
- Android: `.underlay(view)` on a screen draws a layer behind the whole screen, its toolbars included (it was `Unresolved reference 'bloomUnderlay'`).
- `Animation` in the standard library: `.animation(.timingCurve(0.3, 0, 0.38, 1, duration: 770), value)`,
  `.linear(duration:)`, `.easeIn(duration:)`, `.easeOut(duration:)`, `.easeInOut(duration:)`, `.ease(duration:)` and
  `.delay(_:)` (milliseconds), SwiftUI's timings, wherever a motion token goes in `.animation(_:_:)`; a chain from an
  implicit static call (`.linear(duration: d).delay(1300)`) is typed from what is expected.
- `bloom check` fails an app's view that writes a colour instead of reading the theme in scope (B0509): a string holding a colour
  (`"#0095F6"`, `"rgb(…)"`) or `Color(red:…)` of written channels, in the app package's own files. A colour by name is allowed: an app
  colour token (`defineTokens({ color })`), an illustration's `IllustrationColor`, a shadow, and a file that says its colours are data on
  a line of its own, `// bloom:colour-data <why>`. Libraries (the theme engine, BloomUI) and dependencies are not an app's views.
- `AudioRecorder` records the microphone to an m4a (the web's, a webm) with the voice's level as it goes (`onLevel`, 0 to 1), after asking for the permission; the build declares `RECORD_AUDIO` only for an app that uses it (Android and the DOM).
- `BigInt`: exact integers of any size over the web's `bigint` and Android's `java.math.BigInteger`, for money in base units.
  `+ - * / %`, `<`, `power`, `divided(by:rounding:)` (`BigIntRounding`: `down`, `up`, `floor`, `ceiling`, `halfUp`,
  `halfEven`), `BigInt.parse(_:)`, `BigInt.parse(decimal:scale:rounding:)` (decimal text to base units),
  `multiplied(byDecimal:rounding:)` (a rate given as text), `rescaled(from:to:rounding:)`, `decimalText(scale:)` and
  `formatted(scale:locale:minimumFractionDigits:maximumFractionDigits:grouping:)`, exact for any size. `Codable` as a JSON
  string of digits (a JSON integer is read too).
- `bloom build android --check-only`: writes the Android project and compiles its Kotlin (`:app:compileDebugKotlin`), no APK. `bloom check --platform android` runs no kotlinc; this is what a CI job or a pre-push hook runs to know the app builds on Android. CI also compiles whole apps now (`compiler/crates/native/scripts/compile-apps.sh`: the examples and an app of every BloomUI and BloomSocial module), beside the goldens.
- `bloom.json` takes `platforms` at the top: a library says the platforms it builds for (`"platforms": ["android", "web"]`) and stays a library; an app says them there or in `app.platforms`, not both. `bloomc build --lib --platform` refuses a platform the library does not list, and `bloom build <platform>` one a `path:` dependency does not. The schema (and the VS Code extension's copy) has it.
- `bloom.json` takes `modules`, what a folder cannot say of its module: `{ "FeedIsland": { "native": "island" } }` marks a module a native island, as `Package.bloom`'s `native: .island` does. A name no folder gives is B0816, with the closest one; the schema has it. ADR 0012 adds the design of build variants (flags beyond `DEBUG`, modules a variant leaves out), not built yet.
- BloomSocial (`ui/social`, an optional package an app adds by path), its first module `Stories`: `StoriesTray`, the row of
  avatars in their story rings (the warm gradient while something is unseen, green for close friends, thin grey once seen,
  "LIVE" on the ring's foot, the reader's own "Your story" first), scrolling sideways, its skeleton while loading; and
  `StoryViewer`, full screen, unfolding from the avatar pressed: the segmented progress row, the author row (age, sound, menu,
  close), a tap on the trailing two thirds steps on and on the leading third back, a hold pauses (and hides the chrome), a
  downward drag closes, the people turn as a cube on a phone and slide on a wide window (a 9:16 card on the dark backdrop with
  arrows, ← → Space). Pictures (cover, or whole over their blurred copy), videos (their own length) and words on a colour, with
  overlays placed by fractions; the reply field with quick reactions, like and share, or "Seen by" on the reader's own. The app
  passes `[StoryUser]` and hears back through `onSeen`, `onReply`, `onReact`, `onLike`, `onShare`, `onMenu`, `onViewers`,
  `onOverlay` and `onClose`; nothing reaches the network. Making a story is native only (`STORY_CREATION`, a platform file): the
  web views, replies and reacts. `examples/Stories` tries it out.
- BloomUI's `Sidebar` takes what the kit's conversation sidebar gives it, so an app composes its own rows into the one sidebar instead of drawing a copy: `contentPadding` (the expanded inset, 7 for a conversation sidebar), `contextualTopToolbar` (a selection's bar in the header row's place), `toolbar` (the tools under the header), `content` (the app's own rows after the destinations, hidden on the rail), `SidebarLogo(wordmark:)` (the app's name beside the mark, in a slot that collapses), and the secondary rows (`SidebarNavItem(secondary: true)`) drawn in the foot over the `footer`.
- `.blur(radius)`: the view's own pixels blurred by a Gaussian of that radius in points, past its bounds (the web's `filter: blur()`, Compose's `Modifier.blur`, SwiftUI's `.blur(radius:)`): a photo's blurred bands beside a reel. `.blur()` with no radius is still the island material.
- `Browser.fragment`: the fragment of the page's address without its `#` (`location.hash` on the web, `none` on
  Android), for a page handed a secret in its fragment (a hosted checkout's `#cs=…`), which no server's log sees.
- `Browser.open(_:target: .sameTab)`: the web leaves the app for the address in this tab (a checkout handing the payer on to
  the merchant's `success_url`); a script address never navigates. Android opens a Custom Tab, as `.newTab` does.
- `EmbeddingPage`: a page drawn inside another page's frame talks to it (`isEmbedded`, `post(_:to:)` at exactly the origin
  given, never `*`, and `next(from:cancellation:)`, which hears only the parent window and only the origins named), for an
  embedded checkout's `ready`, `resize` and `complete` and the host's restyle. Off the web it is not embedded.
- `bloom check` warns (B0500) on a button made by hand (`.onPress` on a stack, a text, an icon, a label or a group that also paints itself:
  `.background`, `.glass`, `.corner`, `.border`, `.ring`, `.blur`, or says `.role(.button)`), on a repainted Button (`.background`, `.corner`,
  `.padding`, `.border` or `.ring` on a Button or a FAB) and on a look chosen by the scheme (`.when(.dark)`), each naming the Button
  configuration or the token to use instead (ADR 0015). A rule reads a member written by its name (`.role(.button)`, `.when(.dark)`).
- One Button (ADR 0015, phase 2): `.size(.compact | .regular | .large)` (32; 36, 44 under touch; 44, 52 under touch), `regular` by default on
  the web, Android and iOS, the older rungs (`xs` … `xl`) still drawn; `.shape(.squircle)` (CSS `corner-shape: squircle`, Bloom's superellipse
  on Android, the continuous corner on iOS) and `.shape(.rounded)` (30 % of the height) beside `.pill` and `.circle`; `.selected(on)` (the
  toggle's state, `.pressed` its older name), `.fullWidth()` and `.badge(…)` on a Button. A glass Button keeps the size it asks for (glass no
  longer forces one). `FAB` is a Button configuration (the accent's tinted glass, `xl`, a squircle) and draws nothing of its own. A wider
  token set takes an environment value (`.controlSize` reaches a Button's `buttonSize`). `ButtonGroup` stands at `regular` by default.
- `Button(…).tint(.inverse)`: the theme's text colour as the fill and its background as the label, in the scheme in scope (a `.colorScope`
  included), on the web (`.bl-inverted`), Android (`inverted`) and iOS: one Button where an app drew two and chose one by `.when(.dark)`.
  A Button's tint is `buttonTint`, the tones and `inverse`.
- `bloom check` holds a package to every platform its manifest lists (a library's `platforms`, all
  three when it lists none): the web's files as the DOM build compiles them (B0960, B0961), and the
  program the Compose and SwiftUI backends emit, as `bloom build android|ios` would before Gradle or
  Xcode. Before, what a platform could not draw showed only in `bloom test`, `bloom build` and the
  dev server, so a package that passed `check` broke its apps. `--platform web,android,ios` picks
  the platforms; each one's result is cached.
- BloomUI `CheckoutSheet`: a checkout's content, generic over who sells and how they are paid: the order's lines and totals
  (already formatted by the host), the ways to pay (`CheckoutMethod`, a disabled one visible with why), the chosen way's own
  content (a provider's fields in a `WebContent`, a wallet's hand-off) and the pay button, with the selection, the amounts
  and the authorization the host's. It never holds a card number, computes a price or decides an outcome.
- `.aliaLight(corner?, paused?)`: Alia's light, the spectrum of the "Ask Alia" button, drawn round any view by the Kotlin
  backend (one AGSL shader in the draw phase, 30 frames a second, at rest when the system's animations are off, Android 13
  and later) and by the DOM backend (a conic gradient turned by one Web Animations track behind an SVG mask of the outline,
  at rest for reduced motion, `paused` and out of the viewport). SwiftUI reports it (B0960) and the React host draws nothing
  for it.
- `App(permissions:)` is written into the standalone Android manifest, and `App` takes
  `declaredPermissions:` (`<permission android:protectionLevel="signature">`, what the app defines for
  the apps of its signer) and `queries:` (`.package("…")` and `.provider("…")`, Android 11's package
  visibility), in the standalone and the hybrid manifests alike. An app that declares permissions
  needs `BLOOM_ANDROID_CERT_SHA256` to make a store release, so it cannot be released under a key
  that would take the names from the apps signed with the right one.
- `bloom build|run <android|ios> --target native|react-native` names the build (the standalone
  application, or the hybrid over React Native) instead of leaving it to the manifest, so
  `bloomc build android --target native --store`, the call of oxy's `android-release.yml`, works.
- `bloom build android` of a standalone application copies the Kotlin of the package's `.native`
  targets into the app's sources, so the bare calls an `extern native "…"` makes are answered by
  them (before, the project compiled with an unresolved reference). A native target whose Kotlin
  directory is missing is an error naming it.
- Kotlin: `.restorationKey("feed")` on `ScrollArea`, `ScrollView`, `VirtualList` and `SuggestionStack`: the scroll state is saved under that key (`rememberSaveable(key = …)`), so a keyed scroller comes back with its screen, out of a composition the stack let go of, and across a restart of the process. See [scroll restoration](../docs/web-scroll-restoration.md).
- `App(fonts: [...], resources: [...])` packs the app's own files: fonts (`.ttf`, `.otf`) go to the Android project's
  assets as `fonts/<file name>`, where the runtime reads Bloom's faces (`InterVariable.ttf` or `Inter.ttf`, and
  `BlomusModernus-Regular.ttf` with `-Bold.ttf` for the display steps), and images (`.png`, `.jpg`, `.webp`) as
  `resources/<file name>`, which `Image("name")` draws by their name without the extension, before the app's image
  resolver is asked. A file the package names that is not there stops the build by its path.
- SwiftUI compiles `@Namespace` and connects a sheet's matched geometry transition to the bounds of its authored `.glassID` trigger. The native sheet keeps its content, actions and safe area while opening and closing. Reduce Motion skips the zoom.
- `bloom.json` (ADR 0012): a package's manifest in JSONC with a published JSON Schema (`schema/bloom.schema.json`), holding only the app (`app`, with `platforms`) and its external `dependencies` and `bindings`. Its modules are its folders (`components/Feed` is `import Feed`, a source root's loose files the root's module), their dependencies their files' imports (a cycle is B0805 with the files), its routes `app/` (the `Route` enum in the module `Routes`, `RouteScreen` and `App` in the app, both under `.bloom/routes/`; a top `_layout.bloom` without `content` is the app's root view), its tests `*.test.bloom` beside the code, its fonts and pictures `assets/` and its catalogs `locales/<lang>.json` in i18next's form. `Package.bloom` keeps working; a package with both is B0817. `bloom new` writes the new layout.
- File routes take `[[name]]`, a last segment the address may leave off (`app/@[username]/[[tab]].bloom` is `/@:username/:tab`, one case with `tab: String?`).
- `bloom ir` and the Kotlin program read a target's own files: an app at the package's root no longer takes its nested modules' files too.
- BloomGO's bundle (ADR 0005, D6): `bloom_ir::bloomgo` builds a whole project as Bloom IR under a
  `bloom-go/1` manifest (canonical JSON, the SHA-256 of every module, the runtime catalog
  `bloomGoRuntime`) and verifies one as a device does: shape, runtime, size, hash, IR decoding and
  verification, with a refusal for a tampered or missing module, a path that is not its hash, a
  newer runtime ("update BloomGO") and another format. The dev server and QR (`bloom run go`)
  come next.
- `bloom run go [--lan] [--port N] [--platform android|ios]` (ADR 0005, D4): compiles the package
  to a BloomGO bundle, serves it from a dev server behind a per-run token, prints a QR code and the
  `bloomgo://host:port/session#token` link, and recompiles on every save (the app long-polls
  `/poll?rev=N`; a compile error is sent too). The server refuses a request with a browser
  `Origin` or a `Host` it does not answer to, and listens on the loopback unless `--lan`.
  `bloom ir --go --out <dir>` writes the bundle (`manifest.json`, `ir/<sha256>.blir`).
  The QR encoder is in `bloomc` (byte mode, level L, versions 1 to 10), checked by decoding its
  output for every mask and size with a reader.
- `bloom run go` has Expo's terminal (ADR 0005, D4): a banner with the project and the runtime, the
  QR code in half blocks (black on white on any theme; plain glyphs with `NO_COLOR`, `TERM=dumb` or
  no terminal; left out, with the link, when the terminal is narrower than the code), the link and
  the address, a status line of the connected phones (`● 1 device: Pixel 10 Pro (android)`, or
  `◌ waiting for BloomGO to connect…`) and one line per rebuild (`› Rebuilt in 412 ms · 1 device`).
  A compile error is shown with every diagnostic and the last good bundle stays (and the app's poll
  now carries all of them, not only their count). On a terminal it reads keys (`a` opens BloomGO on
  the Android device connected to adb, with `adb reverse` on the loopback and never an emulator; `r`
  reloads; `c` clears; `?`; `q` or Ctrl-C) and puts the terminal back as it was; on a pipe, in CI or
  with `--no-interactive` it prints plain lines. The poll may name its device and platform
  (`device=`, `platform=`), kept in memory only. The bundle's manifest revision now follows the
  server's own, also after a failed build.
- `SidebarNavItem(href:)` and `SidebarLogo(href:)`: on the web a destination (docked panel, drawer and rail) and the logo are real links (the address on hover, a new tab on a middle click, a held modifier key or from the menu, crawlable), the selected one `aria-current="page"`; a plain click or tap is still the item's press, so the app navigates as it did.
- `Bundle.main.version` and `Bundle.main.build` read the app's own `App(version:, build:)` of Package.bloom:
  from the manifest on Android, from the entry the DOM build writes on the web. An app no longer keeps
  a copy of its version that a script has to compare.
- The standard library has `Permissions` (`status` and `request` for `.camera`, `.microphone`, `.photos`, `.location`,
  `.contacts` and `.notifications`, answering `.undetermined`, `.granted`, `.denied` or `.blocked`), `PhotoPicker`, and the
  live camera: `CameraController` (`facing`, `flash`, `torch`, `zoom`, `flip()`, `capture()` giving a `CapturedPhoto` with its
  thumbnail) and `CameraPreview(camera:)`, on CameraX on Android and `getUserMedia` on the web. An Android app that uses the
  camera gets the CAMERA permission, a non-required camera feature and CameraX in its build, and no other app does.
- `DocumentPicker.pick` links on Android (the Storage Access Framework).
- `BottomSheet` takes `.presentationCornerRadius(_:)` and `.bleed()`, on Kotlin and the DOM: an attached panel with the corner and
  the edge-to-edge content of a camera.
- `ChatComposer($draft, { onSend: send, onMicPress: dictate, placeholder: "Ask", maxLines: 4 })` is drawn by
  the Kotlin backend as the one compiled composer (the same `PortableComposer` that `Composer` is), and
  a `{ onMicrophone: … }` option of `Composer` or `ChatComposer` gives the send's slot a microphone
  while the draft is empty, as the React Native composer does. The DOM draws `Composer`'s options too; its
  `ChatComposer` is still reported.
- One bar, one geometry: `ComposerBar.bloom` derives the outside disc from the control and the capsule's
  inset (`outerDiscSize = controlSize + 2 * capsuleInset`), and every circular control of a bar
  takes one edge (the control inside the field's capsule, the disc outside it) on Kotlin, the DOM and
  React Native, so the main button is never larger than its neighbours.
- `Color(mix: a, with: b, by: t)`: a colour mixed from two colours, `a` toward `b` by a fraction (`by: 0` is `a`, `1` is
  `b`; SwiftUI's `Color.mix(with:by:)`). `a` and `b` are any colour (a role like `.muted`, `Color(hex:)`, another mix), so
  the mix follows the theme and dark mode, and `t` may be computed (`(score - 1) / 99`). It is a `Color`, so it goes
  wherever a colour goes. A literal `by:` outside 0 to 1 is B0502; the other labels are B0207. The DOM backend writes CSS
  `color-mix(in srgb, …)` over the roles' theme variables, Kotlin interpolates in sRGB at draw time (`bloomColorMix`),
  SwiftUI resolves it in the palette that paints it. The React renderer reports B0960: its colour tokens have no theme to
  mix a role in.
- `Color(light: a, dark: b)`: the colour of each scheme, `a` in light and `b` in dark. Both are any colour (a role, a
  `Color(hex:)`, a mix), and it is a `Color`, so it goes wherever a colour goes. The DOM backend writes CSS
  `light-dark(a, b)` (the page's `color-scheme`, set by the theme in scope, answers it), Kotlin chooses by `LocalDark`
  where the view draws (`bloomColorPair`), SwiftUI by the palette that paints it. The React renderer reports B0960: its
  colour tokens have no scheme to choose by. Other labels are B0207.
- Compile the shared Composer into DOM, Jetpack Compose and SwiftUI, with one portable Bloom view for both layouts. Library builds also honor an explicit DOM renderer. Unsupported host integrations report their names during emission.
- The folded pill (`Composer(layout: "pill", expandOnFocus: true)`) draws the add button (`leading`) and the mode
  control's icon (`compactModeControl`) at the start of its line, as the React pill does; focus fades them out
  while the card's toolbar row takes `leading` and `modeControl`. `ComposerFocusLayout` takes the folded
  pill's start as an optional fourth view.
- `Composer` and `ChatComposer` take the app's own parts of the bar as views, as the React composer's slots:
  `modeControl` (the mode or power control, beside the add button and inside the card the field expands into on
  focus), `leading` (an add button of the app's, in place of `onAccessory`), `trailing` (between the field and
  the action) and `emptyAction` (drawn where send would be while the draft is empty, the microphone staying
  beside it). One compiled composer draws them on Kotlin, Swift and the DOM. The microphone is its own view,
  one disc of the bar's edge.
- `bloom dev web [--port N] [--view Module/View] [--editor …]` (ADR 0006): the page in development. Every
  module is served from memory as an ES module (no bundle), and a save compiles only the file that changed (and
  the files that import it, when what they see of it, its interface, changed), tells the open page by
  server-sent events and swaps the changed views in place: their `@State`, scroll and focus are kept, a
  compiler error shows over the last good page with `file:line:column` and closes on the next save that
  compiles, and what cannot be applied in place (the entry, `Package.bloom`, a resource, a font, a string
  catalog) reloads the page back at its route, scroll and typed text. The production build is untouched
  (the same bytes as before, checked on two apps) and holds none of it.
- The inspector (`Alt+Shift+I`, Alt+click): every drawn node carries `data-bloom-src="file:line:column"` and
  `data-bloom-view`; hover shows the view, its origin, size, padding and margin, click opens the file in the
  editor (`--editor vscode|cursor|zed|idea|<URL template>`, `$BLOOM_EDITOR`), Shift+click copies its path, and a
  panel lists the view tree with each view's state, props and environment. The origins come from the new
  `bloom_lang::Options::devtools`, which only `bloom dev web` sets.
- `bloom dev android [--device <serial>]`: `bloom run android` as a loop. It builds, installs and starts the app
  on the running emulator, and again on every save of a source, resource or the manifest, coming back at the
  screens it was at (a debug-only content provider records the route stack; a release build has none of it).
- `.documentTitle`, `.documentMeta`, `.documentLink`, `.documentLanguage` and `.documentStructuredData` on the DOM. Android: `.documentTitle` sets the activity's title while the view is composed (`BloomDocumentTitle`) and puts the previous one back; the other four draw nothing there. SwiftUI drops all five (no document).
- The DOM draws `.onScreenFocus` and `.onScreenBlur` (`$screenFocus`): the body each time the screen is in front, its cleanup when another
  screen covers it, the page is hidden or the screen goes.
- A pill `Composer` on the DOM draws its `attachments` (the tile row, with the picture, the file chip and the round remove), `suggestions` (rows of
  50 with an emoji and a line of text) and `recording` with `levels` and the cancel, stop and send callbacks (a row of 44 with a wave and three
  discs of 34), with the Compose runtime's measures. A `blob:` URL is a picture's `src`.
- A class another module declares and a file constructs (`Dictation()`, with no `init`) is imported as a value, not as a type: the DOM and React
  builds of such a file threw `Dictation is not defined`.
- The DOM draws `ScrollArea`, `LinearGradient`, `Tabs`/`TabItem`, `AiChatUserMessage`/`AiChatAssistantMessage`/`AiChatMessageLine`,
  `ContextMenu` (a right click or a long press), `AmbientField`, `SuggestionStack` (the welcome deck, on a CSS scroll timeline) and a
  ZStack's `.alignment`.
- `alert` and `confirm` have a DOM implementation (`system-dialogs.web.ts`, no React), so a DOM build of an app that asks the person
  something bundles.
- A DOM build follows the modules of a dependency package that live outside the package's directory
  (`.module("Surfaces", path: "../src/ui")`), and the glyph table holds the social set's single-path icons (`ShareIcon`).
- The DOM build draws `.colorPreset`, `.seed` and `.colorScope`: the view and what is inside it in a preset's or a
  colour's palette (variables and baked paints, solved at run time by Bloom's engine) and a colour scheme of its own.
  A theme on the root view is the page's.
- The DOM build draws the display, chat and list nodes the native app uses (before each was `B0960`):
  `Avatar`, `AgentAvatar` (the preset's still portrait), `Badge`, `Chip`, `EmptyState`, `Skeleton`,
  `SkeletonGroup`, `Card`, `Image`, `MessageBubble`, `TypingBubble`, `Markdown` (Bloom's own parsers: tables,
  task lists, streaming), `VirtualList` (a row closure, `.itemKey`, `.onEndReached`, `.scrollPosition(id:)`),
  `Submenu`, `ChatComposer`, and `.underlay`, with the modifiers each takes. The same `.bloom` draws on Android
  and the web.
- The DOM build keeps the stylesheet rules of a node only for a page that draws it: the `/*needs:…*/ … /*end*/`
  parts of `nodes.css` (the text field's, and each new node's) were minified away with their markers, so every page
  carried them.
- The DOM runtime the compiler embeds gains `dock.ts` (a pinned row tells its screen's top toolbar when it docks), and the stylesheet
  keeps the dock's rules for a page whose bundle holds `bl-dock-mark`. A Rust test pins the Kotlin half (the 12dp lead, the scrim out
  and the surface fill in as the list's first pinned row docks) to the DOM's lead.
- The DOM draws `EmptyView()`: a view that draws nothing (hidden: no room, no gap in its stack).
- The DOM renderer draws `ErrorBoundary`: the compiler gives its content to the runtime as one function, so the boundary builds it, catches an error thrown while it is built and builds it again on a retry. SwiftUI says B0960 for `ErrorBoundary` (a Swift view cannot fail while it draws) instead of calling a view the runtime does not have; Kotlin keeps drawing the content as it is, since Compose cannot catch what a subtree throws while it composes.
- `--renderer dom` draws `HoverCard`, `UserHoverCard` and `ActivityHeatmap`: the trigger is built with the page and the card is one function the runtime calls when the
  card opens (under the chain's environment), so a feed of posts builds no cards. Kotlin and Swift draw the trigger alone, never composing the card, with
  the node's own modifiers saying nothing there (`tests/golden/hover_card_trigger.bloom`); any other modifier on a `HoverCard` is a problem on Kotlin.
- The DOM draws `ImageMessage` (one photo fitted into 260 by 320 at its aspect ratio, or `MediaAlbum`'s packed grid with a "+N") and a
  `MessageBubble`'s `.mediaFit(.bleed | .inset | .bare)`, as the Compose runtime does.
- On the DOM, what a linked view says of itself to assistive technology (`.label`, `.hint`, `.accessibilityState`) is applied to its `<a>`, after `.link(href)`, whichever side of it they are written: on a link they describe the link.
- The DOM backend accepts the `.aspectRatio`, `.tracking` and `.textCase` modifiers.
- The DOM build draws `NavigationStack`, `push`, `replace`, `dismiss` and `href`: a stack of screens over the
  browser's history, each at the path of its `Routable` case, with Back in the top toolbar of a pushed
  screen that has a `.title`. `tabs:`, `sheets:` and `action:` are not drawn yet.
- `.scrollEdge(.soft)` on the DOM: on a touch window the content is clear at the window's top (and a bottom toolbar's, bottom) edge and whole
  from `env(safe-area-inset-*)` plus 40px, on the same 17-stop smoothstep as the Compose runtime; a desktop window (fine pointer, no safe
  area) has no mask. It is the default of a top toolbar on a `.topToolbarPlacement(.overlay)` screen. `softToolbar` keeps the toolbar's veil.
- The web DOM backend compiles the `.sheet(…)` presentation and `BottomSheet` body with their visible controls and dismiss actions.
- The DOM build draws `NavigationStack(tabs:, action:)`: Bloom's tab bar under the page (a tab replaces the page,
  the action is its button, a pushed screen covers it), with the glyphs of the tabs' icons imported from
  Bloom's set at build time.
- The DOM renderer supports logical text alignment and tabular digits in compiled text.
- A `.bloom` page that calls `toast(…)` builds for the DOM: it was an unresolvable import of the language's React entry, and is now the DOM runtime's own `$toast` (no React, no router). `toast.dismiss(id)` (or `toast.dismiss()`) is a member of `toast` on every target, and `action:` with `onAction:` is an option of every toast; Kotlin's runtime takes both (`toast.dismiss`, a text button on the card). See [toast on the web](../docs/web-toast.md).
- `.haptics(enabled)` on every backend that vibrates: the Kotlin runtime's long press, selection tick
  and material press ask a `BloomHaptics` scope, SwiftUI sets `bloomHapticsEnabled`, and the DOM build
  takes it as a no-op. An app turns haptics off by declaration (`.haptics(preferences.haptics)`) instead of
  providing a silent `LocalHapticFeedback` from Kotlin of its own.
- `HTTPClient.stream(…) { chunk in … }` and `.streamLines(…) { line in … }` read a response as it arrives
  (a model's answer, server-sent events) on Kotlin and the web: the closure runs while the request is
  open and the call returns when the body ends. A failing status is an `HTTPError` with its body,
  a cancellation closes the connection, and a character is never split between two chunks.
- `Task.signal` in a Kotlin `.task { }` compiles (the coroutine's cancellation is what stops the
  request) and `await Task.cancellation` waits for it.
- `scripts/jvm-programs.sh` runs one program with `PROGRAM=<name>`.
- `.keyboardShortcut` takes a closure and the `.scoped` flag, and `Kbd` is a DOM node. On Kotlin a closure is the action in place of the press; a key sequence, a chord written in the key's text and `.scoped` are a named problem (not a shortcut that never fires). SwiftUI says B0960 for `.keyboardShortcut` instead of calling a `bloomKeyboardShortcut` the runtime does not have.
- `.keyboardShortcut("k", .command, .textFields)` on Kotlin, for a physical keyboard: the compiler emits the runtime's `BloomShortcut(key, flags…, enabled =, action =)` beside the view, with the press the view already has (a button's action or its `.onPress`; `.disabled(cond)` is `enabled`), and the generated `MainActivity` hands every key to `BloomShortcuts.dispatch` before the views see it. `.command` is Ctrl or Meta; the modifiers are held exactly; a key typed while a text field has the keyboard is the field's unless `.textFields`; one press per key down. On the DOM the same modifier is the runtime's `m$keyboardShortcut`, and `Command`, `CommandGroup` and `CommandItem` are DOM nodes (Kotlin does not draw the palette yet and says so). See [keyboard shortcuts and the command palette](../docs/keyboard-shortcuts-and-command-palette.md).
- The Kotlin backend draws `AgentAvatar({ preset: "blue_beret" })` as the preset's still portrait, from
  Bloom's own renderer (`scripts/generate-agent-portraits.mjs`). A character that paints a part of its
  own, `.mood`, `.paused` and `.interactive` are reported when the file is emitted.
- The Kotlin backend draws the AI chat's own turns: `AiChatUserMessage` (the question on the neutral surface, end-aligned
  with the web's bleed), `AiChatAssistantMessage` (the reply's blocks, no surface) and `AiChatMessageLine` (a paragraph, a
  `.tint(.secondary)` status line, `.selectable(false)`, or a block), with the web's reveal (`animate`) and the app's own
  `actions` and `feedback` rows as views.
- `AmbientField({ entrance, paused, intensity, layout, state })`: the colour field behind the welcome and the chat, drawn on
  one canvas in the draw phase (no recomposition per frame, no blur, redrawn at 30 Hz, still when the system's animations are
  off), on Kotlin. The spec entry is hand-written until the TypeScript side lands.
- The Kotlin backend draws `MessageBubble`, `TypingBubble` and `Markdown`: a bubble from each side with
  its place in a run, three typing dots, and a reply as blocks (headings, lists, quotes, rules, code
  blocks) and spans (strong, emphasis, strike, code, links), still-arriving text closed as it will close
  with `.streaming()`, a link's action with `.onLinkPress`. `AgentAvatar`, `ChatEmptyState` and
  `InlineMarkdown` are still reported.
- The Kotlin backend draws `ChatEmptyState`, `ComposerBanner`, `SuggestionList`, a `ChatComposer`'s
  `banner`, `attachments` and `suggestions` options (the app's own structs are the rows), and
  `Text(InlineMarkdown(…))`. `CompactComposer` is still reported.
- `.colorPreset(…)`, `.seed(…)` and `.colorScope(…)` draw a view in a `ColorScope` on Android, with
  a literal token or a value the app computes (the person's accent and appearance). The root view of
  the app's `App` also sets the system bars through the generated activity, so an app declares its
  theme in `.bloom` and no Kotlin has to be written or the activity rewritten. The Kotlin runtime
  has `ColorPreset` (generated from the spec) and `ColorScopeMode`.
- Android compiles a BottomSheet and its menu inside the composition that owns the presentation. Dismissing or removing that presentation releases its controls.
- The Kotlin backend draws `Skeleton`, `SkeletonGroup`, `Badge`, `Chip` and `EmptyState` (before, each
  was `the … node is not supported by this backend yet`), in the page's own colours: a badge's
  style, tint, size, glyph, `.dot()` and `.max()`; a chip's style, tint, size, `.toggle()`,
  `.selected()` and `.onClose()`; an empty state's glyph, description, style, media, actions,
  illustration and caption. A badge's `.color` and `.placement`, a chip's `.hue` and an empty state's
  `.suggestions` are reported when the file is emitted.
- A glyph is written by its name where a modifier takes one (`EmptyState("…").icon(.robot2)`,
  `.trailingIcon(.arrowRight)`); the checker answered `B0212 which type's case is …`.
- A package imports the modules of another by `path:` (`.package("OxyCore", path: "../core/bloom")`,
  `import OxyCore`, a target lists the package in its `dependencies:`). The checker reads the
  module's public declarations, the Kotlin backend compiles the modules the app imports into its
  program (under the app's Kotlin package, `bloom.<app>.<module>`), and `bloom build android` copies the
  Kotlin of the `.native` targets of every package it depends on. A module of one name in two
  packages is B0807; a package the target does not depend on is B0802. The TypeScript library build
  still has no place for a module outside its package (`npm:` on the dependency imports it from
  the npm package's `bloom` entry, as before).
- The names the toolbar rename retired (`.header`, `.footer`, `.headerPlacement`, `.initialHeaderHeight`,
  `.initialFooterHeight`, `Header`, `ChatHeader`, `AiChatHeader`, `AiChatMobileHeader`, `PageFooter`) are B0952
  with the new name as the fix-it, instead of "has no modifier" (B0501) or "cannot find" (B0202), and the call
  is checked as the new name. `bloomc fmt --fix` now applies B0952's fix-its, and `bloomc migrate --from 0.x`
  applies them after the syntax, so a project moves to `.topToolbar(TopToolbar(…))` and `.bottomToolbar(…)` in
  one command (on Mention's 35 `.bloom` files that used them: 37 uses, none left, no new diagnostic).
- A screen's route values are reactive reads: on the DOM the arm of a `switch` on a reactive value reads what its pattern binds through the value while the arm holds (`case let .watch(id)` gives the screen a getter of `id`), so `RouteScreen` hands a screen that stays for another address of its case the new values, and the arm is drawn again only when the case changes.
- `@reuse` above a case of a `Routable` enum, and `@reuse struct WatchScreen: View` in file routes: a push of another address of the case over its screen is a new entry drawn by the same screen (the DOM's route table lists it as `reuses`, Kotlin's case says `routeReuses`).
- File routes take a folder whose value the address may leave off when only such values are under it: `clips/[[postId]]/[[mediaIndex]].bloom` is one route at `/clips`, `/clips/42` and `/clips/42/1`; Optional values at the end of any `@route` are left off from the last one, on the DOM and in Kotlin's route table.
- An `AppLayout`'s `.sidebar(value)` takes a `Sidebar` node, a `let`-bound one included: any other
  view is B0502, its fix the view as the `Sidebar`'s content. A destination's `.sidebar(Bool)` is
  unchanged.
- A `Sidebar`'s `.bottomToolbar { collapsed in … }` is a builder of one `Bool` (each line a child), emitted
  as a function of it; `.bottomToolbar { … }` is a builder, as a `Panel`'s. On Kotlin, `AppLayout` and
  `Sidebar` stay reported as uncovered (the native host's, ADR 0004).
- (A draft named the shell's sidebar `.navigationSidebar`; that name never shipped. The shell's
  sidebar is `.sidebar`, as before.)
- `AppLayout { content }`: a shell's builder is its one page; none, several or a `for` is B0507.
  `Panel(.main)` names a panel by its id's token (`panelId`), never a string (B0502 with the
  token as its fix): a node's token argument is checked as a modifier's. On Kotlin, `AppLayout`
  outside an island is reported as the app's shell, the native host's (ADR 0004).
- Standalone packages run `bloom test` using Bun and the embedded DOM compiler. Test discovery, name filters and assertion diagnostics work without installing host packages. Adopted Expo applications continue to use their Jest adapter.
- The SwiftUI target compiles controlled bottom sheets, including nested presentations, accessibility labels, materials, and dismiss callbacks.
- The Kotlin top toolbar draws the title block of the design's chat headers: `.titleVisual { … }` (an avatar or a
  cluster of them), `.titleLayout(.stacked)` (the visual above the label, hung from the row's top) and
  `.titleAppearance(.capsule)` (the label in a glass island 24 round that rises over the centred visual's foot),
  with `.titleAlign(.center)`. `TopToolbar` takes the three as modifiers in the spec, the React host passes them to
  Bloom's `TopToolbar`, and the typed views have them.
- `Validatable` (ADR 0007): declarative validation in the language, derived at compile time like `Codable` and written as
  plain Bloom for every backend. Constraints are attributes on the field (`@Min`, `@Max`, `@MinLength`, `@MaxLength`,
  `@MinCount`, `@MaxCount`, `@Pattern`, `@Email`, `@Url`, `@Refine`, `@Valid`, each with `message:`).
  `T.validate(value)` gives every `ValidationIssue { path, code, message }` of any value, and the `T.decode` of a `Decodable`
  type reads every field and throws one `ValidationError` of all the problems, each with its path (`address.street`,
  `tags[2]`). Messages are `String.localized` keys (`validation.<code>`). New diagnostics B0834 to B0839, among them a
  `@Pattern` that is not a regular expression, checked at compile time.
- `Viewport.shared.regular`: the window's size class, observed. A window 768 CSS pixels wide with a fine pointer on the web (600 dp on
  Android) is regular; a phone or a touch screen is compact. A view that is one thing on each (a menu or a slider) reads it through a
  member (`private let viewport = Viewport.shared`) and is drawn again when the window crosses.
- `App(fonts:)` is the DOM build's too: the app's `.ttf` and `.otf` faces (`InterVariable.ttf` or `Inter.ttf`,
  `BlomusModernus-Regular.ttf` and `-Bold.ttf`) are copied to `fonts/` in the build and declared as `@font-face`, the
  display face only where the page names it, so the web draws the headline and the text in the app's own faces with no
  Bloom install in `node_modules`.
- The web build writes the whole favicon set from `App(icon:)`: `favicon.ico` (16, 32 and 48), `icons/icon-{32,192,512}.png`, `apple-touch-icon.png` (180) and, when `adaptiveIcon:` has a background, a maskable `icons/maskable-512.png` made of its layers (the adaptive icon's safe zone enlarged to a maskable icon's); the manifest lists the 192 and 512 icons Chrome asks of an installable app, and the page links them. The pictures are scaled by the code that scales Android's launcher icons (`bloom_android_res::Raster`, now also laying one layer over another and scaling up bilinearly), not a second image pipeline.
- `App(title:socialImage:socialImageAlt:)` are new fields: the page's title where it says more than the app's name, and the link preview's picture (copied as it is, with its size and type in the head, `twitter:card` `summary_large_image`). The head also carries `application-name`, `mobile-web-app-capable`, `apple-mobile-web-app-capable` and `apple-mobile-web-app-title`.
- `bloom dev web` serves the same head, manifest, icons and `public/` as the build; it used to serve a bare page, so a development page had no favicon and a 404 for its manifest. See [the web build's head and site files](../docs/web-site.md).
- `bloom build web --renderer dom` writes the page's head and the site's files from `Package.bloom` instead of a fixed `index.html`: `App(description:lang:themeColor:themeColorDark:url:)` are new fields, and with `displayName:`, `splash:` and `icon:` they give `<html lang>`, the title, `description`, a `theme-color` for each colour scheme (by default the theme's own page background), `manifest.webmanifest`, the icon and touch-icon links, `favicon.ico` (the icon's PNG in an ICO), the canonical address and Open Graph and Twitter's basics. A `public/` folder at the package's root is copied into the build as it is (`robots.txt`, `.well-known/`, an app's own `sw.js`); no service worker is written unless the app brings one. See [the web build's head and site files](../docs/web-site.md).
- The test server (`bloom run web`) serves every file of the build by its path, folders included, and answers an address with a file extension that no file answers (`/sw.js`, `/favicon.ico`, `/manifest.json`) with a real 404 instead of the page.
- The standard library has `WebSocket`: `WebSocket.connect(url, headers:, protocols:, cancellation:, onOpen:,
  onMessage:, onBinary:, onClose:, onError:)`, `send`, `sendBytes`, `close(code:reason:)` and `isOpen`, over
  the platform's own `WebSocket` on the web and in Node and over OkHttp on Android (the app's build file takes
  OkHttp only when the program uses the module). A connection that ends is over: reconnecting is the
  program's, with the wait `WebSocketBackoff` gives (`WebSocketBackoff.realtime`: 1 s doubling to 30 s, ±50 %).
  `cancellation: Task.signal` closes it when the `.task` leaves. A browser cannot send headers: `connect`
  with any reports it as an error and does not connect.
- `TaskSignal` on Android can be listened to (`onAbort`), as the web's `AbortSignal` is.
- The pill `Composer` draws the files waiting to be sent (`attachments`, `onRemoveAttachment`), the suggestions over the card (`suggestions`, `onSelectSuggestion`) and a recording that takes the field's place (`recording`, `levels`, `onCancelRecording`, `onStopRecording`, `onSendRecording`) on Android; the placeholder is centred while the pill is folded.
- `.size(.xl)`: the control scale's rung above `lg` (56 dp), a token of `controlSize` (xs 24, sm 32, md 36, lg 44, xl 56; `docs/control-sizing.mdx`). A `Button` draws it on Kotlin and the DOM (56 high, the large button's type, 16 of side room, a 24 glyph); other controls read it as `lg`. Swift's metrics take it as `lg` (a button 56).
- BloomUI's `CoverHeader` (`import CoverHeader`): a profile's cover band (a photo, a view, or the popover fill) with the
  content rising over its lower edge, the kit's geometry (a 170 band, 45 of overlap, the actions 12 in at its
  bottom-trailing corner), written in Bloom as two layers of one `ZStack`, so the DOM, Compose and SwiftUI draw it from one
  source.
- `NavigationPanel(scroll:, onScroll:)`: a host that keeps a panel (a Deck's workspace) owns where each of its screens was scrolled to, by entry key. The DOM tells it each place as it is written (a screen left, the page hidden or put away) and restores from what it holds, so a reload, another device or another viewer's workspace comes back to them; a place a list cannot hold yet (rows still loading) is written again as the screen's tree changes, until it is held, the person takes the scroll or 8 s pass. Android's runtime takes and ignores them (its stacks keep each screen's saved state by entry).
- `ColorPresets.bloom`: `colorPresets()`, `handleColorPresets()`, `premiumColorPresets()` (the theme's own lists, in the registry's order) and `namedColorPreset(_:)` (a persisted name as the token `.colorPreset` takes), for an app that lets a person choose a colour; the DOM reads the paint engine's registry, the React build `@oxy.so/bloom/theme`, Android `BloomPresets` (which now lists `handleNames` and `premiumNames`).
- `.colorPreset(none)` is allowed: the view is drawn in the colour around it, as `.colorScope(none)` already was.
- BloomUI's `Deck` keeps a panel's `colorPreset`, `options` (the app's own switches, `DeckState.setOption`) and each screen's places in its snapshot and `apply`; `Deck(colors:)` gives the panel settings a Base color row and draws the panel in its colour (a screen's own colour is laid over it), `Deck(more:)` adds groups of the app's rows after the first; the first group is one `GroupedSection` of titled rows as the original's.
- `bloom dev web`'s page, in an editor's preview frame, loads a bridge (`/@dev/preview.ts`) the editor speaks with by
  `postMessage`: it sets the colour scheme and the locale, outlines the nodes a line of a file drew, mounts one view of
  a file by itself, toggles the inspector, and reports the page's address. The inspector's open-in-editor (its click
  and Alt+click) asks that editor to reveal the line instead of opening an editor URL. Outside a frame nothing changes.
- The VS Code extension's **Bloom: Open Preview** frames the page as a phone, a tablet or a desktop window, in light or
  dark and a locale of the package, follows the active file (a route's screen, or a view drawn by itself), hot-reloads
  on save, reveals the line a node was drawn by on Alt+click, and outlines what the cursor's line drew.
- `choose(title:message:confirmLabel:alternateLabel:cancelLabel:destructiveAlternate:) async -> DialogChoice` in the standard library's
  `Dialogs`: a three-way question (`.confirm`, `.alternate`, `.cancel`), as a composer's "Save draft?" asks Save draft, Discard and Keep
  editing. The DOM draws the three buttons stacked in that order (the alternate in the negative colour when it destroys, and the dialog
  opening on cancel then, so Enter never discards); Android's `DialogHost` draws them on its card (`BloomDialogs.choose`, whose default
  for another host asks the confirm or cancel half); a React app, whose surfaces confirm with two buttons, is asked the confirm or
  cancel half. Dismissing it is `.cancel` everywhere.
- The DOM renderer draws `.animation`, `.animatesColors` and `.delay` (they were B0960); `.transition`, `.keyframes`, `.repeatForever`, `.phases` and `.matchedGeometry` still are.
- `--renderer dom` draws the `"avatar"` tab icon (Mention's Profile tab: the reader's avatar in the glyph's place) as
  Android does until there is a picture, a disc that is the primary when selected, instead of failing the build with
  "not an icon of Bloom's set".
- A DOM build resolves `@oxy.so/bloom-language/core` (`defineTokens`) to the runtime's own table of values, so a
  package that declares app tokens (`defineTokens({ avatarSize: { member: 28 } })`) bundles.
- The DOM renderer draws `@Environment(\.locale)`: the standard library's `Locale` of the language strings are
  shown in (`Locale.prefer`, else the device's), observed as `String(localized:)` is, so a change of language
  draws again the places that read it. It was B0960. Kotlin already drew it.
- The DOM renderer draws an `@Observable` model bound where the view draws, not only one a member holds: a body
  `let` (`let session = MentionSession.shared`), an `if let` and a `for` row's item subscribe to the fields the
  view reads of it, where they are bound. A model only a handler or a method reads (`if let p = player { p.pause() }`
  in a function) is read when it runs and needs no subscription: it no longer stops the build. It was B0960.
- A web build lowers `Field`, `Label`, `Picker`, `RadioGroup`, `Table` and its parts, `Breadcrumb`, `BreadcrumbItem` and
  `Fill` to the DOM runtime's nodes (and `.error`, `.multiple`, `.width`, `.share`, `.minWidth`, `.sort`, `.collapses`,
  `.separatorView`) instead of refusing them (B0960). A breadcrumb item's `.link` is its own anchor, and `.link` on a
  `ListItem` wraps the row in one.
- The web DOM target can compile the `.onLongPress` modifier.
- The DOM renderer draws `.link(href)` on a stack or a text (`m$link`): the compiler applies it after the rest of the chain, so every other modifier reaches the view whichever side of `.link` it is written. `.link` on a `Button` or a list row is B0960 for now. Kotlin already draws it on a stack and a text run.
- `.scale(_:)` on the DOM (was B0960): CSS's own `scale` about the view's anchor, a token (`.swell`, `.pressed`…) or a computed factor, its layout the unscaled one's as SwiftUI's `scaleEffect` and Compose's `Modifier.scale` keep it; it composes with `.rotation` and plays under `.animation`.
- `--renderer dom` draws `SuggestionList(kind, rows, options)`, as Android draws it: the app's structs as its rows (a mention's avatar or
  initial, a command's `/`, an emoji itself; the label, the handle beside it, a second line; a heading where `group` changes), the active
  row marked from `activeIndex` (an option or `.activeIndex`) and reported as the pointer rests on a row (`onActiveIndexChange`),
  `onSelectSuggestion(row, index)` on a press, "Searching…" while `loading` and "No results" with `showEmpty` (`loadingLabel`,
  `emptyLabel`), `maxHeight`, and listbox semantics. A press never takes the focus from the text being typed; inside a `.popover` the
  panel is its surface. Mention's composer shows it over its text for `@mentions` and `#hashtags`.
- `--renderer dom` draws `.underline`, `.strikethrough`, `.italic`, `.textShadow`, `.horizontalSpacing`,
  `.verticalSpacing`, `.position`, `.cursor`, `.pressFade`, `.inverted`, `.onDoubleTap` and `.scrollLinked`
  (B0960 before), and its `@Environment` value that is not drawn names the key it read instead of always `\.locale`.
- The DOM draws `.onHover`, `.allowsHitTesting`, `.scrollEdge(.softToolbar)`, the chat shell's `sidebarCollapsed` option and a centred toolbar title over the panel; a right click runs `.onLongPress`; the focus composer stays open while its own menu holds the focus; the suggestion deck opens on the native spring. See `docs/dom-web-app/README.md`.
- Markdown code blocks and tables scroll inside their box and no longer widen their container.
- `--renderer dom` draws `.when(condition) { v in … }` (B0960 before): the closure's chain is the variant
  recorder's methods (`v.frame({ width: "640" })`), not modifiers of a node. A scheme or a state (`.dark`,
  `.hovered`, `.focused`, `.pressed`) is B0960 naming it.
- `@Environment(\.isInButtonGroup)`: whether a view is drawn inside a `ButtonGroup` (one capsule, each button its segment), so a button of the app's own drops the fill or glass the group already paints. The group sets it on every target: on the DOM the compiler provides it around the group's content, on Kotlin `ButtonGroup`'s `LocalButtonGroup` is `Environment.isInButtonGroup`; SwiftUI has the key and reads `false` until it draws a group.
- `FileData.dataURL(of:mimeType:maxSide:quality:)`, `CapturedPhoto.dataURL(maxSide:quality:)` and `PickedDocument.dataURL(maxSide:quality:)` read a picked or captured file into a `data:` URL, optionally scaled down and written as a JPEG (Android and the DOM).
- File routes (ADR 0010): `routes: "app"` on an `.app` or `.module` makes the files of the target's `app/` folder its routes, as Expo Router's `app/` is. `index.bloom` is its folder's address, `p/[id].bloom` is `/p/:id`, `@[handle].bloom` is `/@:handle`, `docs/[...rest].bloom` is `/docs/*rest`, a group `(shop)/` adds no segment, `_layout.bloom` is the view around its folder's screens and `+not-found.bloom` any other address; `X.web.bloom` is the same route on one platform. Each file's one non-`private` view is its screen: it names the case (`PostScreen` is `Route.post`) and its stored properties are the case's values. The toolchain writes `Routes.generated.bloom` (the `Route` enum with its `@route`s and `RouteScreen`) whenever it reads the package, so typed navigation, `href`, deep links and the DOM's and Kotlin's route tables are the hand-written form's. Mistakes are `B0850` to `B0854`, each with the fix.
- `bloom new` starts an app on file routes: a welcome `index.bloom` that says where to edit, a `+not-found.bloom` and an `_layout.bloom`.
- `@route` takes a catch-all last segment, `*rest`, the rest of the path as a `[String]` value, tried after the other routes of its rank (one at the top after every other), on the DOM and on Kotlin.
- The DOM draws `Redirect(to:)`: it puts the route the path names in place of the screen in front of its stack (it was `B0960`).
- The media viewer on Android grows out of the picture that was pressed and shrinks back into it, as on the DOM: the view `.fullScreenCover($open, Gallery(items))` is chained on is drawn in the scope of its pictures (`GallerySourceScope`, `rememberGallerySources()`), every `Image` in it records where it was placed, and `GalleryCover` moves and scales the viewer onto the page's thumbnail (its `previewUri`, else its `uri`) and clips it to it at the gallery's corner (`GalleryFlight.kt`, held to the DOM's frames by `GalleryFlightConformance.kt`), on the kit's native springs, the thumbnail hidden while it stands in for it. Every close flies to where the current page's thumbnail is then, or fades at the centre; the predictive Back gesture shrinks the picture as it is drawn. With the system's animations off it only fades.
- Home-screen widgets (docs/home-screen-widgets.mdx). `bloom.json`'s `app.widgets` declares each one, platform-neutral: its `name`, the `view` of the package's `Widgets` module (`widgets/`) it draws, the `data` function its entry comes from (`async throws`, a `Codable` result), its picker `label` and `description` (catalog keys), its `cells`, `minSize`, `minResize`, `maxResize` and `resizable`, its `refresh` (minutes) and `rotate` (seconds), its `colorPreset` and `dynamicColors`, and a `preview` picture. A widget view takes `entry` (`none` before the first read) and any of `width`, `height`, `tick` and `fontScale`; widgets naming one data function share its entry, its refresh and its rotation.
- The Android build compiles them to Jetpack Glance (`glance-appwidget` 1.1.1, WorkManager): the widget module's views against the runtime's Glance subset of BloomUI (`so.oxy.bloom.widget`: `VStack`, `HStack`, `ZStack`, `Text`, `Image` by resource name or https address, `Button` with `.link`, and `.spacing`, `.padding`, `.frame`, `.grow`, `.background`, `.corner`, `.foreground`, `.font`, `.weight`, `.lines`, `.label`, `.link`), a `GlanceAppWidget` and a receiver per widget, a refresh worker and a rotation chain per data function (scheduled while a widget is placed, cancelled with the last, a failed read keeping the last entry, the rotation stepping only with the screen on), the manifest's providers with their `appwidget-provider` XML, and the picker's strings in every locale of the app's catalogs. Colours are the wallpaper's on Android 12+ and the preset's day/night pair below; a tap opens the app's route, never a browser.
- `bloom_lang::widgets` holds a widget's views to that subset: a node, a modifier, state or an effect outside it is B0860–B0862, naming what a widget draws instead; a declaration whose view or data function `widgets/` lacks, or in the wrong shape, is B0863. iOS (WidgetKit) reads the same declaration later; the web has no widgets.
- `HTTPClient.beacon` sends a request that outlives the page, for a report flushed as the page hides or closes (an analytics batch): `fetch`'s `keepalive` on the DOM, with the client's headers and its authorizer's `Authorization` (which `navigator.sendBeacon` cannot carry), and a request on the task scope on Android. Its answer is not read and a failure is dropped.
- `HTTPClient` takes an authorizer and a 401 hook, so a bearer that expires no longer has to sit in `headers`
  (Mention's G13): the chain
  `.authorizing { request in await session.authorization() }` and `.whenUnauthorized { await session.refresh() }`.
  The authorizer is asked for the `Authorization` value of every request (`HTTPRequestInfo`: its verb and URL); `none`
  leaves the client's headers as they are, a value replaces the client's `Authorization` header. On a 401 the hook runs
  once and, when it answers `true`, the request is sent again with the authorizer asked anew; `false`, or a second 401, is
  the `HTTPError`. `send` and `stream` retry (a 401 has delivered no chunk), `upload` only authorizes. The refresh is single-flight per client authorization: when
  several requests get a 401 together `whenUnauthorized` runs once, the others wait for that same answer (a `false` too) and each
  sends again once, and a request sent before a refresh that has since succeeded does not start another. Both Kotlin and the
  DOM compile the one `HTTPClient` in the standard library, held by a JVM conformance against a local server and by jest.
  `HTTPClient` stays `Equatable`: two clients are equal when they share the same `HTTPAuthorization`
  (a class, so a closure's identity). The Swift runtime's `HTTPClient` has neither yet.
- `HTTPClient.download(_:query:name:type:cancellation:)`: a `GET` saved as a file the person keeps (a PDF, an export)
  without its bytes crossing into Bloom as text. It goes with the client's headers and authorizer and refreshes once on a 401, as
  `send` does; the web downloads the body as a `Blob` under `name`, Android streams it to the cache, asks where to keep it (the
  Storage Access Framework's create-document) and copies it there. True once saved, false when the person backs out; a status
  outside 200–299 throws its `HTTPError` and saves nothing. An Android app that compiles HTTP now registers the activity's results.
- `HTTPClient.upload` sends a local file (a picked document, a captured photo, a recording) and text fields as `multipart/form-data`, streamed, with progress and cancellation (Android and the DOM).
- `.cameraSwitch` and `.flashlight` are glyphs of the Android runtime (the camera's flip button and its torch).
- `Keyframe` and `KeyframeTrack` in the standard library (SwiftUI's `LinearKeyframe`, `CubicKeyframe`, `KeyframeTrack`), what
  `.keyframes(_:_:)` plays; `.onToolbarRoom` and `.aliaVoice` modifiers.
- What a large upload and a video upload need, on the DOM and Android: `HTTPClient.putFileRange` PUTs bytes `start..<end` of a picked file straight to a presigned URL (a storage multipart part) with nothing of the caller's, no header and no credentials, streamed with the bytes sent reported, its status the caller's to read (a 403 is an expired URL); `FileDigest.sha256(of:)` hashes a file a slice at a time, never whole (an incremental SHA-256 on the web, `MessageDigest` on Android), as an upload addresses a file before it sends it; and `VideoProbe.metadata(of:)` reads a video file's upright frame and length before it is played or uploaded (a detached `<video>` reading only its metadata on the web, `MediaMetadataRetriever` on Android), what tells a vertical clip from a wide video.
- `bloomc build --lib` builds a library that imports a module of a package it depends on by `path:`: the dependency's modules are compiled into `<out>/deps/<package name>/`, or imported from `<npm>/bloom` when the dependency names its npm package (`.package("OxyCore", path: …, npm: "@oxy.so/core")`). It stopped with "outside the package: a library's modules are its own".
- A button that is a link: `Button(…).link(href)` draws on the DOM as the button on a real `<a href>`
  (`LinkButton`: the address on hover, a new tab on a middle click, Tab and Enter; `none` is a button
  again), where it was B0960, and `.linkTone(.primary | .secondary | .text)` draws on the DOM: a plain
  button as Bloom's link action (no container, its views 4 apart, the tone's ink with no fill, the label
  underlined under a pointer). On Android a button's and a text's `.link(href)` reach the runtime (a tap
  opens it with the platform's opener; a text is the primary ink, underlined), a plain link button has no
  container, and `Button(Icon(.link), Text(site))` lays its views in one row instead of failing to
  compile.
- `LiveAudioRoom` joins its rooms on Android: an app that compiles `LiveAudio` declares LiveKit's Android SDK (`io.livekit:livekit-android:2.31.0`, its audio routing read from JitPack for the `com.github.davidliu` group alone), `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS`, and takes out the SDK's camera permission (unless the app's own `Camera` asks for it), its screen-capture permission and service, and keeps the JNI glue WebRTC loads by name from R8. The room connects with the token, plays every other participant, tells its state (`.disconnected` once and last), who is in it and who is speaking on the main thread, and publishes the microphone only when asked, as the web's does.
- `bloom lsp` offers code actions beyond a diagnostic's fix-it: **Add `import X`** for a name of another module
  (B0202), a B0508 `.margin` rewritten to the view's outer `.padding` when nothing after it paints or reads the box and
  no press or gesture covers the view (`.zIndex` can be removed; `.offset` and `.position` have no mechanical rewrite),
  a key added to the base catalog with its `defaultValue` (B0840) or to the locales that miss it with the base text
  (B0842), and **Extract to locales/en.json**: a string literal becomes `String(localized: "home.goToTheFirst",
  defaultValue: "…")` and its key is written into the catalog, nested as i18next writes it (the catalog is made when
  there is none). The VS Code extension shows them as quick fixes and refactors.
- `bloom lsp` serves colour swatches (`textDocument/documentColor`) for the colour roles written as tokens
  (`.foregroundStyle(.primary)`, `.background(.card)`), in Bloom's own palette and the editor's scheme
  (`initializationOptions.colorScheme`), and shows a token's value on the web in its hover and completion (`.md` of
  `.padding` is 12 px, `.primary` its light and dark colours), read from the DOM runtime's generated scales and fallback
  palette. The VS Code extension draws the swatches.
- `bloom lsp` completes a modifier's or a stack's token after `.` (`.padding(.md)`, `.foregroundStyle(.muted)`,
  `.frame(maxWidth: .full)`, `VStack(alignment: .leading, spacing: .sm)`) in the set's order with the token each compiles
  to, the glyphs where an icon goes (`Icon(.heart)`, `.icon(…)`, `icon: "home"`), a `Routable` enum's cases with their
  values as snippet placeholders (`Route.p(id: ▢)`, the file routes' generated enum too), the public names of the
  package's other modules with the `import` they need, the package's pictures in `Image("…")` and its string keys in
  `String(localized: "…")`. Lowered names (`Type$method`) are no longer offered.
- The VS Code extension inserts the server's snippets and the edits a completion brings (an `import`), and shows its
  documentation and order.
- `bloom lsp`'s hover shows a declaration as written (`public func greeting(name: String) -> String`, `struct Card: View`)
  and its `///` doc comment, read from the file that declares it (another module's, the standard library's); a modifier's
  parameters, a token's set (`.md` of `space`, `.xxl` as `"2xl"`) and a node's kind, each linked to its section of the
  language reference.
- The VS Code extension renames across the package (F2, with the server's refusal as the message), shows signature help
  inside a call, and follows a definition the server answers with several locations.
- `bloom lsp` checks for one platform when the editor names it (`initializationOptions.platform`, the
  `bloom/setPlatform` notification: `web`, `android`, `ios`, or none for each platform's): only its `#if os(…)`
  branches are read, and a module's platform files resolve for it (`Row.web.bloom` on the web; `Row.android.bloom`,
  then `Row.native.bloom`, then `Row.bloom` on Android), as the builds pick them; the checker resolves `./X` the same
  way whenever `Options::platform` is set. The VS Code extension's status bar chooses it (kept per workspace,
  `bloom.platform` until then).
- `bloom lsp` answers `bloom/routes` (`{ uri }` of a package or one of its files): the app's routes from its `Routable`
  enum, the file routes' generated one or a hand-written one, each with its case, values, address (`/`, `/p/:id`,
  `/@:handle`, `/search/:query?`), redirect and where it is written (its file of `app/`, or its case's line). The VS
  Code extension shows them in the **Bloom Routes** view: a click opens the file, its buttons open the route in the
  browser through the dev server, in the preview, or copy its address.
- `bloom lsp` serves inlay hints: a string key of the package's catalogs written in a `.bloom` file
  (`String(localized: "home.title")`, `Text("home.title")`) shows its base text beside it, every locale's text and the
  locales that miss it in its tooltip. The VS Code extension shows them, and marks in the catalogs themselves the base
  keys a locale misses, how many a catalog misses, and the keys only a locale has.
- `.mask(LinearGradient(…))`: the view drawn only where the gradient is opaque, the gradient's own frame and offset
  placing it, so a mask moved under `.animation()` sweeps across the view. Drawn by the DOM backend. The opacity rung
  `'22'` (0.22).
- `.mediaScrim`, a colour role: the wash a press or a caption sits on over a picture, a video or a bubble (`spec.glass.media`'s scrim, the
  same in every scheme): `--media-scrim` on the web, `GlassTokens.MediaScrimAlpha` on Android and iOS, where an app wrote
  `.black.opacity(…)`.
- **What a screen reader and a UI test read, on Kotlin.** These used to reach the node as arguments it doesn't take, so the file didn't compile. Each now does what React Native's prop does on Android:
  - `.label(…)` is the view's content description (`accessibilityLabel`).
  - `.testID(…)` is its resource id (`viewIdResourceName`), found by `By.res(id)`.
  - `.liveRegion(.polite | .assertive)` announces the view's changes. `.none` emits nothing.
  - `.hint(…)` is the click label of the view's own `.onPress` ("Double-tap to …"), Android's nearest to `accessibilityHint`. A view with no press of its own, `Button` among them, says nothing more.
- Standalone Compose apps show a localized notice above the app when Android loses internet
  access, including at offline startup. The notice briefly confirms recovery and preserves
  the active screen, focused field and keyboard. Embedded views use their host's notice.
- BloomGO's loader on Kotlin (ADR 0005, A2): `so.oxy.bloom.go` in the Android runtime fetches a
  project from `bloom run go`'s dev server (the manifest, each module by its hash, ETags, the
  long poll) behind the session's token, checks the manifest as the compiler's verifier does
  (format, runtime catalog with "update BloomGO", paths that are the hash, sizes) and every module's
  size and SHA-256, downloads only what a save changed, and parses `bloomgo://` links. Pure Kotlin
  with no network beyond the link's host; held by `scripts/bloomgo-loader-conformance.sh` against a
  local server, which `jvm-programs.sh` runs. No app build includes it yet: the BloomGO
  host copies it.
- `BloomGoLoader` can name its device (`BloomGoDevice(name, platform)`) in every poll, which is what
  `bloom run go`'s terminal shows as the connected phone; without one the poll carries neither.
- Android can draw the microphone, muted microphone and filled telephone handset used by voice call controls.
- Compiled views support fixed rotation, UI test tags and live regions for accessibility. The call stage shares the 31-point glyph size, 422-point control width and on-error colour with Bloom UI.
- The Kotlin backend draws `.environment(key, value)` and `.environment(\.key, value)` of an app's
  `EnvironmentKey`: the view is wrapped in `CompositionLocalProvider(key.local provides value)`, and
  `@Environment(\.key)` inside reads `key.current`. It was written as an `environment =` argument the runtime
  does not have. Held by the `environment_key` golden (compiled with kotlinc).
- Android host: `Submenu("Share") { Item(…) … }` compiles to a runtime composable. On the glass menu it is a row with a chevron
  that opens its own rows in place of the menu's (the engine's submenu layer); elsewhere its rows are a section under its title.
- On Kotlin, `.backLabel(…)` on a screen or on its `Header(…)` names the header's back button for accessibility; it was "Back" whatever the app said. A `Header(…).inPage()` compiles too: the native host's header is always Bloom's own, in the page. Mention's Search and Explore use both.
- `IllustrationView(art, size:)` draws on Kotlin: the runtime's Compose Canvas paints the
  illustration tree (paths parsed once per illustration, non-zero fills, round-joined strokes,
  user-space linear gradients, group transforms and clips as the union of their outlines), fitted
  and centred in its square and hidden from accessibility. Colours with a role blend towards the
  theme's `primaryLight` (`surface`), `vivid` (else `tint`) and `secondary`, the host's when it hands
  them over, else the palette's, rounded as on TS. A generated illustration (`bloom gen
  illustrations`) is one source for React Native and Compose.
- The Kotlin backend draws `ListItem(title)` as Bloom's React Native list row on a phone: `.prefix()`
  in a 36 box, the title (`body-medium`, one line) over `.supporting()` (`body-2-regular`, the
  secondary text, `.supportingLines()`, where `.adaptive` clamps at 3 as React Native does), or the caller's `.content()`, then `.trailing()`, kept when
  it draws nothing so its gap stays; 10 apart, 10 across and 8 down, at least 56 tall
  (`.density("compact")`: 8 apart, 6 across, 30 tall). The row is 28 round; its own `.onPress`
  tints it with the selected fill while pressed, as `.active()` does; `.disabled()` dims it to half
  and takes no press; `.label()` names it. `.link`, `.footnote`, `.attachments`, `.onPrefetch`, the
  selection modifiers, `.rowActions`, `.swipeActions`, `.swipeEnabled` and `.contextMenu` are
  reported as not drawn yet.
- The Kotlin backend draws `StatBar`, `SplitBar`, `Sparkline` and `CappedChipRow` (Mention's G11, with
  `Skeleton`, `SkeletonGroup`, `EmptyState` and `Chip`, which it already drew): `StatBar(label, value,
  max)` with `.tint`, `.trackTint`, `.thickness`, `.trailing` and `.rangeLabels`; `SplitBar(label,
  percent, left, right)`; `Sparkline(series, { width, height })` with `.tint`, `.shape` and `.filled`,
  its curve d3's monotone one, as React's; and `CappedChipRow { … }` with `.lines` and `.spacing`, a
  wrapping row that measures each pill once and keeps the "+N" pill on the last line. Device tests
  (`tests/android/MetersTest.kt`) and the `meter_nodes` golden hold them; the DOM renderer draws them
  too.
- Kotlin: `.position(…)`, a view pinned to its parent's edges and out of its flow, as React Native
  lays out an absolute view. Its edges are written as a record (`.position({ top: .none, leading:
  .none })`, Mention's PostItem elbow) or as labels (`.position(right: .lg, top: insets.top + 8)`),
  each a space token (`-sm` past the edge), a number, or points computed at render. `VStack`,
  `HStack` and `ZStack` lay it out over their box: pinned to both sides of an axis it is as long as
  the room between them; to neither, it sits where the stack puts its first child. It is drawn in
  the order written. The emitter used to write an unknown `bloomPosition` call that did not compile.
- On Kotlin, a screen's `.bottomToolbar { … }` draws at the screen's foot, and the content keeps its height clear. `.replacesBottomBar()` hides the app's bottom bar while that screen is in front. Mention uses them for its signed-out "Don't miss what's happening" banner.
- On Kotlin, `.topToolbarPlacement(.overlay)` starts a screen's content under the floating top toolbar. A `VirtualList`'s `.topToolbarContent` rises under it, the way a profile's banner does.
- On Kotlin, `Button(…).inverted()` takes the theme's text colour as its fill and the background as its label, as Bloom's `inverted` does: the banner's "Create account".
- On Kotlin, a screen whose root is a `VStack` scrolls in its own viewport, as `.screenScroll(.auto)` (the default) does on React Native. The stack is drawn in a `ScrollView`, which keeps the floating header's and the bar's room at either end, so the content no longer starts under the header. `.screenScroll(.content)` and `.screenScroll(.none)` leave the root as it is. A list at the root still scrolls itself.
- The Kotlin backend draws `Search($query)` as Bloom's React Native `Search` draws its field on
  Android: the `TextField` shell as a pill, 44 tall under a finger, the magnifying glass first, and
  the ✕ while the query has text, which calls `.onClearText` and keeps the focus. `.label()` is its
  name and placeholder ("Search" by default) unless `.placeholder()` says otherwise; the return key
  is the search key (`.submitLabel()` changes it) and runs `.onSubmit`, then leaves the field; no
  autocorrect or capitals unless asked; a press that focuses it selects its text. `.autoFocus()`,
  `.focused()`, `.maxLength()`, `.keyboard()`, `.inputMode()`, `.disabled()` and `.editable()` are
  `TextField`'s. A collapsible search (`.collapsible`, `.presented`, `.trigger`), `.tokens` and
  `.trailing` are reported as not drawn yet.
- A Compose app can present a glass sheet from its matching control and return to that control when dismissed. A missing source or disabled animation uses the ordinary sheet presentation.
- SwiftUI renders the sidebar in `AiChatShell` as compact navigation or a persistent desktop column. A bound `.navOpen` controls the drawer and receives dismissal actions.
- `bloom-native emit --target swiftui` compiles supported Bloom views into a Swift package. Native hosts can register islands and exchange typed data and events through the generated entry points.
- Bloom's toaster on Kotlin, `BloomToastStack`. While it is drawn it is the app's
  `BloomToaster.show`, so every `toast(…)` and `toast.success(…)`-style call lands on it, not the
  platform's plain toast. It draws the stack as Bloom's React Native toaster does on a phone:
  - The notification card at its compact scale: radius 16, a 1 px outline, and a 28 status disc
    with the success, error, warning or info glyph, or the spinner for `loading`.
  - The newest toast is in front at the bottom edge, with up to three collapsed behind it.
  - Each toast is dismissed after its duration (3 s; a `loading` toast stays) or with a swipe to
    the left, unless it is `dismissible: false`.
  - A toast with the `id` of one already on screen replaces it.

  A `bloom-native --android-project` app draws the stack over its `App`.
- On Kotlin, `Header(…).titleReveal(.onDock)` docks the floating header as Bloom's `ToolbarDockProvider` does. Over the last 12 before the screen's first sticky row reaches the header, the header's band turns opaque (the surface's fill, over the status bar too) and its title fades in. `.onScroll` fades the title in over the first 20 of scroll. A profile's name shows once its tab strip docks.
- On Kotlin, `.scrollEdge(…)` on a screen or its header draws Bloom's scroll-edge scrim behind the floating header: the surface's colour solid over the status bar, then fading across the header's row. `.auto` fades it in over the first 20 of scroll, `.always` keeps it and `.none` draws none. A docking header's scrim gives way to its fill. A screen without the modifier is drawn as before.
- `scripts/visual-parity`: a harness that draws a screen on the web (Chrome headless, or a capture) and on an Android
  emulator at the same dp size and density, and reports the share of pixels that differ with a diff image; with a
  device check of the reveal drawer. `docs/gemies-component-parity.md` is the inventory and the measured table.
- Android draws `.when(.lg) { v in … }` (a breakpoint is the window's width in dp, `Environment.windowWidthDp`, the
  web's min-width at the same rung) and `.hidden()`, on a node and on a view value: a view's `.hidden()` and the
  `v.hidden()` / `v.hidden(false)` of its variants are one `.bloomHidden(…)`, the last that holds deciding. A
  scheme or a state is still reported.
- BloomUI's `AppShell` (`ui`, [ADR 0008](docs/adr/0008-app-shell.md)): one shell in `.bloom` for the
  DOM and Android, `.docked` and `.centered`, whose bottom bar exists only below `lg`.
- `push(href:)` and `replace(href:)` build for the DOM (were B0960), in a view and in a free function: the route the path names is pushed (or put in place of the screen in front); a URL with a scheme or a path no route names opens outside the app.
- Kotlin: `push(href:)` and `replace(href:)` are callable outside a view (were reported): the runtime's `navigationAddress` opens the route the path names in the stack a bare `push(route)` goes to, a URL with a scheme outside the app. A `Routable` case's value the path does not hold comes from the address's query (`/search?q=x`, a deep link's too); it was always `none`.
- `NavigationStack(leading:leadingOpen:)`: a page before the first tab on Android, as Instagram's camera before its Home. A swipe towards the start
  on the first tab uncovers it as the pager's first page, following the finger, and a fling or the half way settles it; Back or a swipe towards the
  end returns to the first tab; the tab bar fades with the first tab and is not drawn over it. `leadingOpen` turns true only once the page rests in
  front (never while it is peeked at, so a camera there starts only then) and the app sets it to open or close the page. With a leading page the
  first tab's swipe towards the start no longer reaches the shell's drawer, which its menu button opens. The web draws no leading page.
- `NavigationLink(route) { content }`, which the standard library documented and did not have (B0202), is a link to a screen. On the DOM it is a real `<a href>` with the route's address (a case with `@route("/@:handle")` keeps its `@`), reached with the keyboard, opened in a new tab by a middle click or ⌘/Ctrl/Shift-click, and followed in place by a plain click with `pushState` and no reload; it takes a button's focus ring and press scale. On Android it is a pressable that pushes the route, with the press look of a toolbar control (a small scale and dimming drawn in the layer) and the role of a button. It takes any route, so a view of a library that does not know the app's enum takes a `Routable` parameter (`Logo(home: Route.feed)`); the DOM unboxes the existential the compiler passes it. The React renderer draws none (a clear error); not on SwiftUI. The reference's example compiles (a test holds it).
- Navigation by panel: `NavigationPanel(id:, active:, source:, state:, onChange:, openPanel:) { NavigationStack … }` gives each panel a navigator of its own (stack, Back, Forward, `go(_:)`, scroll places) on the DOM and Android, with a serializable history (`NavigationHistory`, entries of `key` and `path`) a host can save and hand back, `goForward()`, `go(_:)`, `canGoForward()`, `navigationHistory()` and `openInNewPanel(route)`, and `NavigationLink(route, newPanel: true)` (a ⌘/Ctrl-click opens a new panel when the host gives `openPanel`). On the DOM the address bar is the active panel's alone and gets the browser's Back and Forward; on Android the system's Back goes to the active panel. A screen fades in per stack, a link to the screen in front is `aria-current`, and the stack announces the new screen. A page of one stack is unchanged, and now has Forward. [docs/panel-navigation.md](../docs/panel-navigation.md).
- `Permissions.openSettings()` opens the app's page in the system's settings (Android), where a blocked permission can be allowed; it does nothing on the web.
- `PhoneInput($number, title)` draws on the DOM and on Android, where it was B0960 and not covered: the number in Bloom's
  text field (the phone keyboard, the `tel` autofill) with the country-code select in its leading slot (the country's 3:2
  flag and `+dial`, an 8 corner, 6 by 4 in), the title with `.required()`'s asterisk and `.showsInfo()`'s glyph, and
  `.description()` under it, the error's when invalid. `.country($iso)` holds the chosen country (`US` by default) and
  `.countries([…])` narrows the list (the select's on the web, Bloom's sheet on Android: flag, name and calling code). The
  countries and flags are one table both platforms draw. A text field's `.trailingIcon` on Android is Bloom's glyph.
- `.popover($open, Popover { … })` draws on the DOM and on Android: a panel anchored on the view the modifier is chained on, presented
  by its binding alone (a press of the view neither opens nor closes it), on `.side(.top | .bottom, .start | .center | .end)` of the view,
  `.sideOffset` away and `.alignOffset` along it, flipped when it does not fit, clamped inside the window, as wide as the view unless
  `.frame(width:)` gives it its own. It never takes focus from where it is: a text field under it keeps the keyboard and its typing (its
  rows' presses do not blur it), Tab goes on, a press outside and Escape (Back on Android) write the binding false, a press on the view
  leaves it open. On the DOM it is the menus' anchored surface (`popover.ts`, `floating.ts`'s anchored presentation), placed again as
  the page scrolls; on Android a non-focusable `Popup` placed against the box the view records (`Popover.kt`: `bloomPopoverAnchor`,
  `BloomPopover`), on the anchored menu's glass. A suggestion list over a composer's text is the use it was made for.
- `present(route)` and `complete(value)` in the standard library's navigation: a screen opened to choose
  something hands its choice back to the screen that awaited it (`let files: [FileRef]? = await
  present(Route.filePicker)`), as SwiftUI's presented flows and Expo's awaited routes do. Any other way the
  screen closes (Back, a drag, the backdrop, Escape, `dismiss()`, a replace) returns `none`. Drawn by the
  DOM's navigator and Compose's navigation alike.
- Realtime at the root: `SocketIOClient.shared(base)` is the app's one connection per server, its namespaces multiplexed over it
  (`on(_:namespace:)`, `emit(_:_:namespace:ack:)`), each connected with a fresh `auth` (`client.auth`, asked again on every
  connection and after a refusal), the server's heartbeat watched, reconnection with backoff and jitter, a pause after
  `backgroundPause` seconds in the background and a wait while offline (`NetworkStatus.isOnline`), resumed at once.
  Listeners, connection hooks (`onConnection(namespace:connected:disconnected:)`, told whether a connection is a resumption, the
  moment to read again what the events missed) and rooms (`subscribe(SocketIORoom(…), settle:)`: one join for every view that
  wants a key, left with the last, joined again after a reconnection, at most `roomLimit` per namespace) return the call that
  stops them, so a `.task` ties them to a view's life. `decodeSocketIOFrame`, `encodeSocketIOConnect` and
  `encodeSocketIODisconnect` read and write any namespace's frames; `SocketIOTransport` lets a test play the server.
- `LiveCounters`, `LiveList` and `LivePresence`: the stores a live event lands in, ordered by the server's version
  (`liveVersion`), so a snapshot read over HTTP and the events that cross it never double count; `examples/LiveChat` is a chat
  over them (messages merged by id, typing, read receipts, catch-up after a drop).
- `NetworkStatus.isOnline`, and `NetworkStatus.onChange` hears the browser's `online` and `offline`.
- `@route("/@:handle")` above a case of a `Routable` enum gives it an address of its own, in place of its name in kebab-case: segments of literals, `:label` values and a literal prefix with a value (`@:handle`), so `/@pepe` is `gemie(handle: "pepe")`. A value is text, a number, `Bool` or an enum with raw values; an Optional last value may be left off. The cases are tried by how fixed their first segment is (a literal one, then a prefix and a value, then a bare value; fewer values first, then as declared), so a static route wins over a dynamic one and `/@pepe` is never a static route. The checker holds the pattern to the case's labels (`B0106`). Kotlin (`Navigation.open`, `href`, the back stack, `gemies://@pepe` and `https://gemies.ai/@pepe` links: `Uri.getAuthority`, `href` keeps the `@`) and the DOM (the address bar, `pushState`, `popstate`, a reload, `%40` accepted, an enum parameter checked against its raw values); the React router (`--with-expo`, React Native) refuses it with a message. tree-sitter's grammar takes the attribute before a case, and `bloom fmt` prints it. Not on SwiftUI yet.
- The `/// path: /@[username]` doc-line convention of the web harness is replaced by `@route`.
- A label the `@route` path does not name is the address's query (`@route("/feeds/view")` over `case feedView(descriptor: String)` is `/feeds/view?descriptor=trending`): `B0106` no longer asks for every label in the path. An Optional one may be left off; any other is required, so an address without it names no case. The DOM reads and writes the query; a Kotlin table is given a link's path alone, so it opens such a case only when its query values are all Optional (`null`), and `href` is the path.
- `@redirect("/")` above a case of a `Routable` enum makes it an address and not a screen of its own: once its screen has appeared the DOM's navigator replaces its entry with the route the path names (expo-router's `Redirect`), and a page opened at it starts with that entry alone, so no tape is seeded in the browser and no entry of the redirecting case is left in the history. The case has no values (`B0106`). The route table carries `redirects`; `bloom fmt` prints it; the React router refuses it with a message; Android has no address bar and draws the case's own screen.
- `seedColor(_:)`: a colour given as text (a merchant's brand colour from a server) as `.seed(…)` takes it, `#rrggbb` from
  `#rrggbb`, `#rgb` or either without `#`, none for anything else, so a theme made at run time from a hex colour
  (`.colorPreset(.oxy).seed(seedColor(brand))`) never reaches `.seed` with a colour it refuses.
- `SessionStore(name:)`: values for this visit only, `KeyValueStore`'s interface over the tab's `sessionStorage` on the web
  (a reload keeps them, another tab never sees them) and memory for the app's process on Android, never written to the device.
- `BottomSheet(…).presentationDetents([.fraction(0.3), .medium, .large, .height(240)], selection: $detent)`: the heights a sheet rests at
  (the standard library's `PresentationDetent`, SwiftUI's), on the DOM and Android. It opens at the selection (the smallest without one); a
  drag moves it between its detents, a flick goes on to the next one its way and a slow release settles on the nearest; a drag below half
  the smallest closes it (unless `.interactiveDismissDisabled()`); its content scrolls only at the largest, a drag that reaches it going on
  as the content's scroll; the keyboard pushes it; reduced motion snaps it. The selection is written when a drag settles, and a write moves
  the open sheet. On the web the panel is as tall as its tallest detent and moves by a transform alone (a registered `--bl-sheet-y`), its
  content's room fitted once per rest; on Android, Compose's anchored drag of the existing sheet with the same anchors.
- Every bottom sheet on the web sits above the on-screen keyboard (the visual viewport's inset).
- `BottomSheet` takes `.maxHeightRatio(r)` (at most that share of the window's height: the original Ask Alia sheet's 0.83) and `.maxWidth(w)` (its widest, centred: 600 for a floating Ask Alia sheet, with `.presentationCornerRadius(40)`), and `.manualActivation()` builds for the DOM (the grip is the one handle there already).
- A sidebar row can say that something is new there: `SidebarNavItem(badge:)` takes a `TabBadge` (a dot, or a number, `99+` past 99, in its tone), drawn on the row's glyph's top end in every form of the panel and said after the row's name ("Activity, 3 new"), on the accent's colour while the row is in front. It is the bottom bar's own mark, one implementation: the new universal modifier `.glyphBadge(_ badge: TabBadge?, _ selected: Bool = false)` puts it on any glyph, the web through `destinationMark` (`bottom-bar.ts`, the tab's mark and the glyph's, one look in `.bl-destination-badge`, seated as a layer of the glyph's own cell so a badge coming moves nothing) and Android through `Modifier.destinationMark` (`Chrome.kt`, which the tab's glyph box draws too).
- `SocialButton(brand, title?)` on the DOM (was B0960) and Kotlin: a provider's sign-in button (Oxy's two-tone mark, Google, Apple, GitHub and the rest), "Continue with …", "Sign in with …" or "Sign up with …" (`.intent`), `colorful` (the provider's fill, the accent for Oxy and Google), `black` or `white` (outlined, with the full-colour mark), `md` 300 wide or `sm` 250, `.iconOnly()` and `.fullWidth()`; ported from the old kit's button with its marks.
- BloomSocial's stories draw their overlays as Instagram's do, on the web and Android alike: words are a caption (18, medium, white over a soft shadow, kept off the card's edges and lined up by where they sit across it, `storyOverlayAlignment`), a link is its glyph and label on a white card, and two new kinds join them: `music`, the song's sticker (its cover, title and artist, `StoryOverlay.subtitle`, on a white card), and `reply`, a reply the story answers (its author's picture beside their words on a dark bubble); a screen reader says each one's title and artist or author and words (`storyOverlayLabel`). Only the page in front loads its next item ahead, a picture or a video's still (`storyPreload`), so a neighbour's page no longer loads what follows its own.
- BloomSocial's stories can share a post or a clip, as Instagram shares a reel: `StoryKind.shared` with `StoryItem.shared` (`StoryShared`: its author, picture, clip, shape, length and words, and where its card sits: its height, its width share and its turn). The viewer draws the card over the story's colour, else over the post's own blurred, darkened picture; a clip plays inside it, muted as the viewer is (the sound button turns it on, `storyHasSound`), its author and its length at the top; "Watch full clip" (a post: "View post") under the author's name and a press on the card open it, its author's name opens them, through the app's `storySharedActions` (the viewer closes first); a post the reader may no longer see is "This clip isn't available". `StoryPreview` draws the card for an app's editor; `storyCardWidth`, `storyCardAspect`, `storyCardBias` and `storyClipLength` are its rules.
- BloomSocial's stories draw Instagram's sticker set, the same in an app's editor and in the viewer (`StoryOverlayContent`):
  styled words (`StoryTextStyle`: six faces, three backgrounds, alignment), a tag, a place, a picture or a print that develops
  (`StoryPhotoFrame.polaroid`), a GIF, an emoji that reacts, the author's picture, a poll, an emoji slider, a question, a countdown,
  "Add yours" and a reveal card, and a drawing (`StoryDrawingView`, `StoryStroke`). The reader's acts and the author's results go
  through the app's `storyStickerActions` (its `state` read live). A story not revealed is drawn blurred until the reader writes
  (`StoryItem.revealed`, `blur`), names its sticker in the author row (`attribution`), plays its song's snippet
  (`StoryMusic.previewUrl`) and may fade its colour into a second (`backgroundEnd`); ✕ sits beside ⋯ on phones too.
- An editor's canvas math (`StoryCanvas.bloom`): `storyCanvasMoved` (kept on the frame, snapped to the middle with its guide),
  `storyCanvasPinched` (sized 0.2 to 5, square turns snapped), `storyCanvasOverTrash`, `storyStrokePath`, `storyStrokeCaps`,
  `storyStrokeAppending`, `storyStrokesErased`.
- The stories viewer holds still while the app keeps something open over it (`storyViewerHold`, `StoryViewerHold(held:)`, read
  in the viewer's body: a question's answer sheet and its keyboard no longer run the story on under them), and a story's card opens
  it full screen as the ring does (`StoryTileButton(user:content:label:)`, unfolding from the card).
- `SocketIOClient` speaks Engine.IO's transports as the standard client does (`transports: ['websocket', 'polling']`, now its default `SocketIOTransport.engine()`): a WebSocket first and, where it closes before the server says anything (a server with no WebSocket upgrade, such as a local Bun dev server, or a network that blocks it), HTTP long-polling over `HTTPClient`, which probes a WebSocket on the same session (`2probe`, `3probe`) and moves to it (`5`) once the poll in flight has come back, the frames that waited sent after the move. After a WebSocket that failed, the transport's next connections start with polling. `.webSocket` keeps the WebSocket alone; `EngineIOSocket` and `EngineIOPolling` are what a test hands in. `HTTPClient.send` takes a plain `text:` body. Web and Android.
- `SocketIOClient`: a Socket.IO client written in Bloom over `WebSocket` (Engine.IO v4 on the WebSocket transport, the default
  namespace, events and acknowledgements, the heartbeat, reconnection with `WebSocketBackoff`), with its frames read and
  written by `decodeSocketIOPacket` and `encodeSocketIOEvent`. It comes from PeablePay, where it was checked against
  Peable's gateway.
- `SortableChipRow` and `SortableChip` draw on the DOM and on Android (they were B0960 and not covered by the Compose
  backend): chips wrapped 8 apart, a press that travels 6 is a drag (the chip, 0.85 opaque, follows the pointer and takes the
  place of the chip whose centre is nearest), the arrow keys and the screen reader's "move earlier / later" actions move a
  chip by one, `.onReorder { keys in … }` hands the new order as `[String]`, `.onDragChange { dragging in … }` a `Bool`,
  `.trailing(…)` follows the chips and `.disabled()` stops the reordering while the chips keep their presses. On Android a
  node's views spread from a list (`..items.map { … }`) are one content drawn in a loop, as a trailing builder's `for`.
- A standalone web application built with the DOM renderer shows Bloom’s localized offline and connection-restored notice above the page. Network changes preserve focused fields and their drafts. Fixed headers can clear the notice with `var(--bloom-connection-notice-height, 0px)` as the document scrolls.
- Build a new Bloom app directly into a Compose APK, a signed Android App Bundle with per-ABI APKs, or a SwiftUI application. The CLI can also generate projects for Android Studio and Xcode.
- The standard library's web runtime loads a locale's catalog when it is preferred (`registerCatalogSources`, `loadCatalog`): while it loads, a key shows the catalog the page started with, and the views reading the locale are drawn again once it is in. The locale preferred last is remembered (`bloom.locale`) for the next visit's first file.
- `AppLifecycle`: `isForeground`, `onForeground(_:)` and `onChange(_:)`, from the page's visibility on the web and the started activities on Android (no lifecycle library), for work that catches up when the app comes back (a token refresh). iOS is not written yet.
- `Browser.origin` (Browser): the origin of the page the app runs in on the web (`location.origin`, such as `https://app.example.com`), for what must name it, as a sign-in bridge's redirect does; `none` off the web (Android, `bloom test`) and for an opaque origin (a `file:` page).
- `Browser.open(_:)` and `PopupWindow` (Browser): a URL in a new tab on the web and a Custom Tab (or the browser) on Android; on the web a popup opened synchronously from a press (`PopupWindow.open(name:width:height:)`, centred, `none` when blocked), navigated later (`navigate(to:)`), whose own `postMessage`s and closing arrive in order through `next(cancellation:)` (`PopupEvent.message(origin:data:)`, `.closed` after the messages it posted). Android has no popups (`none`); iOS is not written yet.
- `Geolocation.current(highAccuracy:timeout:) async throws -> GeoPosition` in the standard library: where the device is now, once (its latitude, longitude and accuracy in metres), after asking for the location permission when the person can still be asked, throwing `GeolocationError.denied`, `.unavailable` or `.timeout`. The web's `navigator.geolocation`, Android's `LocationManager` (no Play services; an app that uses it declares ACCESS_COARSE_LOCATION and ACCESS_FINE_LOCATION and registers the activity's permission request), and CoreLocation's Swift for the iOS lane (`Native/BloomGeolocation/ios`).
- `Haptics.selection()` and `Haptics.impact(.light | .medium | .heavy)`: a short tap of the vibration motor (Android's predefined
  effects with the app's `vibrate` permission, `navigator.vibrate` on the web where the browser has it), held off by
  `Haptics.isEnabled`.
- The camera records videos: `CameraController.startRecording(audio:)`, `stopRecording() -> RecordedVideo?` and `isRecording`
  (CameraX's `VideoCapture` bound beside the photo use case where the device takes the three, `camera-video` added to an app
  that compiles `Camera`; `MediaRecorder` over the preview's stream on the web, silent there).
- BloomUI's `CameraShutter` (MediaParts): a tap takes a photo, a press held records, the disc becoming a red square and the ring
  filling over the recording's limit (`cameraShutterFill`, `cameraShutterDone`).
- `ImageManipulator` in the standard library, expo-image-manipulator's `manipulateAsync` in Bloom's shape and the same on every platform: `try await ImageManipulator.manipulate(url, [.crop(x:y:width:height:), .resize(width:height:), .fit(maxSide:), .rotate(degrees:), .flip(.horizontal)], format: .jpeg | .png | .webp, quality: 0.85)` reads an image from a URL (a picker's `content:`, `file:` or `blob:`, an `https:` or `data:` one), turns it upright by its EXIF orientation, applies each action in order and writes a file the app owns (`ManipulatedImage`: its `url`, `name`, `width`, `height`, `size` and `mimeType`, ready for `HTTPClient.upload(file:)`; `release()` lets it go). `ImageManipulator.size(of:)` reads an image's upright size. The web draws into a canvas (`createImageBitmap`, `OffscreenCanvas` or `<canvas>`, `toBlob`), Android into a `Bitmap` through a `Matrix` (`compress`), iOS through ImageIO and Core Graphics; the geometry (crops clamped to the image, a missing side keeping the aspect ratio, a turn growing to its bounds) is one table every platform checks (`runtime/ios/Tests/BloomTests/Fixtures/image-geometry.txt`). A JPEG lays what is clear on white, and where WebP cannot be written the image is a JPEG.
- `Locale.localizedString(forRegionCode:)`: the name of a country or region in the locale's language (`Locale.current.localizedString(forRegionCode: "DE")` is "Alemania" in Spanish), `none` for a code that names none (`?? code` shows the code). Swift's own API: `Intl.DisplayNames` on the web, `java.util.Locale.getDisplayCountry` on Android, Foundation's on iOS. An ISO 3166-1 alpha-2 or UN M.49 code, in either case.
- `QRCode.encode(_:correction:)` and `QRCodeView`: a QR code of a text in pure Bloom (byte mode over UTF-8, levels L/M/Q/H, versions 1 to 40, the mask of lowest penalty), checked against `bloom run go`'s encoder and node-qrcode, and a view that draws its modules in rows of boxes (flow layout only), black on white with the quiet zone.
- `RawLocalStorage` (Storage): `string(_:)`, `set(_:for:)` and `remove(_:)` on the web's `localStorage` under the exact key, with none of the stores' `bloom.<kind>:<name>:` namespace, so a Bloom page shares a key with other code of its origin (a React app's `oxy.auth.v1`). A refused write stays in memory; Android and iOS keep the keys in the key-value store `bloom.raw`. The other stores are unchanged.
- `SecureRandom` in the standard library: `bytes(_:)`, `string(length:alphabet:)` (uniform over the alphabet, RFC 7636's unreserved characters by default), `hex(byteCount:)` and `base64URL(byteCount:)`, and `base64URLEncoded(_:)`. The web, Bun and Node draw from `crypto.getRandomValues`, Android from `java.security.SecureRandom`, iOS from `SecRandomCopyBytes`; no weaker fallback.
- `withTimeout(_:_:)` and `TimeoutError` (Concurrency): the work's result, or a `TimeoutError` once the deadline passes first; the work is then cancelled and the caller goes on at once, even when the work ignores its signal (a race over `Promise`s, `withTimeoutOrNull` on Kotlin, a task group on Swift).
- The camera frames a story as it is shown: its preview and its photos are 16:9 (portrait 9:16), so a photo fills a story's frame
  as it was framed, and a front camera's photo is mirrored as its preview is (Instagram's and the system camera's way), its
  thumbnail too.
- `PhotoLibrary.recent(limit:)`: the device's newest photos and videos, newest first, read in place (`MediaStore` on Android, with
  the photos permission; none on the web): a camera's gallery tile, an in-app picker's grid.
- `CameraShutter(onZoomDrag:)`: while a video records, a slide up from the shutter says how far (Instagram's zoom), and
  `cameraShutterZoom(rise:)` turns it into a zoom from 1 to 8.
- `TextEditor` is typed in as the words it makes (a story's text tool): `.font("28").font(.mono)` is one style as a text's is (its size
  and face, the display face and monospace kept), and `.foregroundStyle`, `.textAlign` and `.textShadow` reach the words typed, the caret
  in their ink, on the web (`--bl-tf-text`, `--bl-tf-align`, `--bl-tf-shadow`, the face's `--bl-text-face`) and on Android (the
  runtime's `TextEditor` takes `foreground`, `textAlign`, `textShadow`). `.frame(width: .fit)` makes it as wide as its longest line, up to
  its parent's width, so a plate behind it hugs the words. On Android it takes `.autocapitalize` and `.autocorrect` too.
- The SwiftUI avatar accepts an exact diameter, explicit initials and their foreground and background colors, including when it is embedded in a shared contact.
- SwiftUI stacks preserve the individual flex factors when a numeric flex shorthand is followed by a separate shrink modifier.
- Generated SwiftUI apps display a localized notice below the status bar when connectivity changes. Embedded Bloom views share their host app’s connection handling.
- SwiftUI chat rows can embed native text, portraits, and controls in their Bloom layout. Maximum widths keep short bubbles fitted, spacers align outgoing messages to the edge, and long presses reach the message action.
- Hosted React Native views can occupy measured SwiftUI island slots, including settings placeholders, controls and portraits. Native settings rows and their controls use the registered Inter variable font.
- Apple islands can report their intrinsic height at the width of the host panel. Wrapped text, content updates and Dynamic Type use the same visible SwiftUI layout.
- SwiftUI compiles platform menus with their Bloom button trigger and native menu actions, including disabled, destructive and keep-open actions.
- SwiftUI settings rows can present a compact choice field bound to application data. The iPhone displays its choices in a full-size Bloom sheet, including when the field is inside a small embedded view.
- `Tab(...).badge(.dot)` and `.badge(TabBadge.count(3).tinted(.danger))` on a `NavigationStack`'s tabs: a mark on the tab that something new is there (ChatGPT's green dot on its dot tab). A dot is 6.5 dp across, a count a 16 dp pill (`99+` past 99), both in a tone (`TabBadgeTone`: accent, success, warning, danger, info) over a cut in the glyph; the tab is announced as `<title>, New activity` or `<title>, 3 new`. Kotlin and the DOM.
- Tabs that are routes (ADR 0010): a routes folder's `_tabs.bloom` is the view around its screens that stays while the tab changes, and may take its folder's address values (`let username: String` in `@[username]/`). Each tab's case gets `@tab("/@:username")` (the address of the screen whose tab it is, checked like `@route`), the generated `RouteScreen` draws them in one arm around `TabContent(of: route) { tab in … }`, the DOM's route table carries `tabOf` and the Kotlin enum `routeTabOf`. B0853 also covers a `_tabs.bloom` without `content`, with a value its address does not hold, beside a `_layout.bloom` or inside another tabs folder.
- `TopToolbar(...).subtitle(...)` and the screen's `.subtitle(...)` on Android and the DOM: a second line under the name in the capsule that opens and closes in height with a fade, polite live region, a status that changes recomposes the line alone.
- A centred `TopToolbar` title on Android is the middle of three slots that weigh the same (the sides `weight(1f)`, the title its own size up to what two controls and a gap leave each side): at the screen's centre whatever the sides hold, nothing measured.
- `TopToolbar(view).presentation(.content)`: the top toolbar is the app's own view across the row (a drawer's logo, title and row of buttons), with no capsule, no title and no islands. The room it measures is the band the screen's content starts below, and the content scrolls behind it; with `.scrollEdge(.softToolbar)` (or `none`, `soft`) it fades over 56 dp. Kotlin and the DOM.
- `.bottomToolbar(view, { placement: "overlay", scrollEdge: "softToolbar" })` fades the content over 56 dp from the bar's top edge into the bar (the top's fade turned over); a screen whose top toolbar says `.scrollEdge(.softToolbar)` gives a foot that names no edge the same fade. Kotlin.
- `TopToolbar(…).titleWeight(.bold)`: the bar's title in a weight of Text's `.weight` set (`light` to `extrabold`),
  over its own 500 (a capsule's 600), written or computed (`strong ? .semibold : .regular`); a composer's "New post"
  in bold. The DOM sets it on the title's name, Android on the label's `FontWeight`; the large title keeps its bold.
- Android and iOS draw Bloom's video player under `Video(…).controls(.automatic)`, as the DOM does (`VideoControls.kt` over media3, the
  picture moving to a window of its own in full screen with the same decoder and surface, the system bars hidden and a wide video turning
  the phone on its side; `Video.swift` over AVPlayer, with picture in picture where the device has it). Android's video reports its buffered
  position, waiting for data, a failure (a retry loads it again from where it was), its shape and its end, and plays at the controls' speed.
  `.labels({ … })` is the runtime's `VideoLabels` on Kotlin and `.labels(play: …)` on SwiftUI; `.onTimeUpdate` and `.onEnded` are the
  view's own. SwiftUI had no `Video` or `VideoPlayer` at all. The glyphs `replay10`, `forward10`, `volumeDown`, `expandDiagonalS`,
  `collapseDiagonal` are in Android's set and `pictureInPicture`, `pictureInPictureExit` in Bloom's.
- `.keyboardNavigation(.rows)` on a `VirtualList`: its rows are one roving focus group. On the DOM `j` and `k` move the focus to
  the next and the previous row from anywhere in the page (not while typing, with a key held or behind a modal), `↓` and `↑` from
  a row, and `Enter` opens the row; only the row holding the group's place is a tab stop, and a row the window gave back is drawn
  and brought into view under the chrome before it is focused, its content kept while it holds the focus. On Android the same keys
  and the D-pad step row by row, each row one stop, a row the lazy list has not composed scrolled to first.
- The VS Code extension's **Convert to Bloom** turns a selection of a React file (a component or JSX, with the file's
  imports) into `.bloom`: the Bloom codemod (`@oxy.so/bloom-language-codemod`) and then `bloom migrate`, which compiles
  the result before it opens beside the file, with what did not convert said at its top. It is a command, an editor
  context menu item and a refactor on the selection.
- The VS Code extension runs `bloom dev web` for the workspace's app (**Bloom: Start Dev Server**), shows its address
  in the status bar (its menu opens the page, the preview, the output, BloomGO, stop), puts the page's compile problems
  (from `/@dev/events`) and the page errors the server forwards (`bloom dev: page error: …`, placed at the view their
  stack names) in the Problems panel, and runs `bloom run go` in a terminal for the BloomGO QR code.
- The VS Code extension is `.bloom`'s default formatter, so `editor.formatOnSave` (left as the user sets it) lays a file
  out as `bloom fmt` does, and **Bloom: Format Package (bloom fmt)** formats the whole package. It also activates in a
  workspace with a `bloom.json` or `Package.bloom`, and its tools keep working when the language server cannot start.
- The VS Code extension makes new files where `bloom new`'s layout puts them: **New Route** (an address as `app/` writes
  it, its screen and values), **New Screen** and **New Component** (`components/<module>/`, a component with a preview
  view the live preview draws), from the command palette, a folder of the Explorer and the Routes view. `bloom.json` is
  read as JSON with comments and validated by the schema the extension carries (the compiler's), so it works offline.
- The VS Code extension lists each package's tests in the Test Explorer (`test("name")` in `*.test.bloom`, by file) and
  runs them with `bloom test` (all, a package's, a file's, or one by its name as Bun's filter), each passed or failed
  with its `#expect` message at its line and the run's output.
- `WebContent(…, appPage: true)`: a page the app serves itself, from its own origin (the small page that mounts a payment
  provider's fields), keeps that origin on the web instead of an opaque one, so its messages reach `onMessage`, it keeps its
  storage and what needs the top page's origin runs inside it (a wallet's pay sheet in the provider's fields). Off by default:
  a page of the app's origin is still framed opaque unless the app says it is its own.
- `WebContent(url:channel:allowedOrigins:permissions:title:onMessage:onLoad:)` and `WebContentChannel`: a third party's page
  inside the app (a payment provider's card fields, a hosted widget) with an origin-checked message line both ways
  (`channel.post(message:)`, `onMessage`). The web draws a sandboxed `<iframe>` (scripts, forms and popups; its own origin only
  when it is not the app's; no top navigation unless `.topNavigation`; `allow` scoped to the page's origin, `[.payment]` for a
  wallet's sheet; nothing inline, so a CSP that lists the provider in `frame-src` hosts it); Android a platform `WebView` with
  no JavaScript interface, no file or content access and the platform's web message channel. The line back is off until
  `onMessage` is given; `https:` only (`http:` for this machine).
- `bloom build web` writes the app's Cloudflare Worker, `.bloom/dist/web-worker/index.js` (ADR 0013): every address that is no file of the build is the page with its status from the app's routes (a real 404 for an address no route has), and with bloom.json's new `web.documents` the page carries the document origin's head, structured data, first frame and status, its redirects, robots.txt and sitemaps relayed, kept at the edge under its public address. `web.redirects` answers addresses that moved with a 301. The app's `wrangler.toml` points `main` at it.
- The web's edge Worker tells the document origin who is asking (ADR 0013, "Edge identity"): with the Worker secret `BLOOM_EDGE_KEY`, each origin request carries `X-Bloom-Edge-Key`, `X-Bloom-Client-IP` (the reader's address) and `X-Bloom-Verified-Bot` (the zone's verified-bot header named by `BLOOM_EDGE_BOT_HEADER`, else `request.cf.verifiedBotCategory`), and a reader's own `X-Bloom-*` headers are dropped. A page served with its document says `X-Bloom-Edge-Cache: hit|stale|miss|bypass`, which is how a purge of its public address is confirmed.
- The DOM draws `import lazy { X } from "./X"`, `Deferred { X(…) } placeholder: { … }` and `preload(X)`: the view's module is imported when it is first drawn or preloaded (`$lazy`), so the bundler puts it in a chunk of its own, and `Deferred` shows its placeholder until each lazy view in it has loaded (`$deferred`), its content in the same frame once they have. A sheet, a dialog or a settings page leaves the page's entry. `Deferred(after:)` is still refused on the DOM (B0960).

### Changed

- The bare tab bar (`.tabBarStyle(.bare)`) takes ChatGPT's measured look on Android: the plate behind the tab in front is opaque and neutral (`#1f1f1f`, a light grey in the light scheme) 76.5 x 50 dp, the tabs 118.5 dp apart, the plate 24.6 dp above the bar's gap, the room the content keeps over it 11.6 dp (a composer clears the plate by 30 px at 420 dpi, as ChatGPT's does), the glyph 24 dp and, in front, filled and in the foreground colour (not the accent). The numbers are `ChromeMetrics.bare*` tokens.
- Android apps can discover a compiled Bloom host at startup and create its native view
  manager when they first display a Bloom view.
- On Android a menu is Bloom's one glass, as a control is: the same body (`GlassTokens`, spec.glass), veiled in the theme's background at the
  scheme's veil, its blur growing to spec.glass.menuBlur (24 dp) as it opens; the menus' own white and black recipes are gone. The glass casts
  no shadow any more (the restored renderer's shadow pass is gone), and a veil named without its share is a tinted glass's (72 %).
- The Kotlin backend writes no `progressiveTopToolbar` and `ScreenChrome` takes none: the toolbars' edges are plain gradients of the
  surface (ADR 0015) and read no backdrop, so a screen records its content for the islands' glass alone (Android 13+), never for an
  edge on Android 12.
- An Android build that is not a store release carries one ABI's native libraries, not all four's (and the obsolete ones some libraries still
  ship): `bloom run android` and `bloom dev android` the device's (`ro.product.cpu.abilist`, asked before the build), `bloom build android` and
  `--release` arm64-v8a, or what `BLOOM_ANDROID_ABIS` names. A live audio room's WebRTC is 7 to 17 MB of native code per ABI: Mention's APK
  goes from 67 MB to 27 MB. `--store` still builds all four.
- The pre-push hook compiles the example apps and an app of every BloomUI and BloomSocial module with kotlinc (`compile-apps.sh --hook`, about a minute warm) when a push changes the checker, the Kotlin backend, the CLI, the Android runtime, the standard library, BloomUI or the examples, where the Android toolchain is installed (else it skips with a warning): CI validates pull requests and main, not a push to `bloom`.
- A `body` that is only a `for` is B0504 "a `for` alone is not a body", on the loop, with the fix
  `Group { for … }` (no box of its own, nothing when the list is empty), instead of "this body draws
  nothing" with a `Text` for the fix.
- A `Menu`, `Submenu`'s panel and a select open on the DOM as one surface that goes from the trigger's rectangle and corner to their own (the
  Compose runtime's `surfaceMorph`): 340ms open, 300ms close, the trigger fading in place over the first third, the rows entering over
  0.45..0.85 and leaving first on close. Reduced motion keeps the fade and scale.
- Removed what nothing used: the Android runtime's old `so.oxy.bloom.color` engine (`Hct.kt`, packed into every app; the theme engine's own is `bloom.bloomthemeengine`) with its broken conformance script, the DOM's empty list of React-only views, a stale `AppShell.bloom.bak`, `GEMINI.md`, the unreferenced `route-override-web.mjs`, `suggestion-deck-chrome.mjs`, `lsp-latency.py` and `bench40.sh`, and the example's React-era `Package.resolved`. The pre-push hook moved beside the pre-commit guard (`scripts/git-hooks`). Tests copy their fixture packages under `target/` before loading them, so a fixture gets no `.bloom/`.
- Android: the top toolbar's edge effect (`.scrollEdge(.auto)` blur and `.always` scrim) is the band from the window's top to the foot of the toolbar's row, with no tail past it (the 12dp scrim tail and the 48dp blur tail are gone). Its ramp is a smoothstep of length `min(48dp, band)`, and the reading content comes back on the same curve. The bottom toolbar's edge is unchanged.
- The chat's islands (`Composer` with `layout: "chat"`) take the pill's measures: a capsule 52 high with its controls 8 from the edge and the pill's corner, and a circle of that height for the action; the files, the suggestions and a recording are the pill's too. The only difference between the two layouts is the grouping.
- `bloom dev web` draws nothing of its own over the app but a small pill of counts: the pill no longer carries the latest message
  (a toast-wide bar that covered a menu's row and took its taps), it steps aside while the app shows a menu, a popover, a sheet or a
  dialog, and the `Updated 2 views` line is said to assistive technology instead of drawn in the corner. The messages are in the list
  the pill opens.
- `bloom dev web` lists the page's problems in a corner panel instead of a full-screen overlay, as
  Expo's LogBox does: a pill with the error and warning counts and the latest message leaves the app
  usable; a click or `Alt+Shift+E` opens the list (a sheet on a phone, a card on a wider window), `Esc`
  puts it away. It lists the compiler's errors and warnings (code, message, place, frame, help and docs
  link), uncaught errors and unhandled rejections with their stack read back to the `.bloom` lines
  (`/@dev/origin`), what an `ErrorBoundary` caught, `console.error` and `console.warn` (the same one
  again is a count) and an update that could not be applied; each entry opens in the editor, copies
  and is dismissed, and the compiler's leave when the next save compiles. The panel has Copy all
  (Markdown), filters with counts (All, Errors, Warnings, Logs), a search, Reload, Pause logs, Clear,
  Dismiss all, framework frames hidden by default, timestamps, the last build's line and the keyboard
  (↑/↓, Enter, c, Esc); it fits a phone (a sheet, actions behind More, 44 px targets) and a desktop
  (a card), and keeps its state across a reload. Shortcut labels follow the system (`⌥⇧E` on a Mac,
  `Alt+Shift+E` elsewhere), in the page and the terminal. A build that cannot start
  opens it by itself; a dev server that restarts with a failing build keeps the page running. Nothing
  of it is in a production build.
- `bloom build ios` and `bloom run ios` need only Xcode: Bloom writes the app's `<Name>.xcodeproj` (one app target
  over the modules' and the runtime's local Swift packages, `App/Info.plist`, a shared scheme) instead of an XcodeGen
  spec, and the SwiftUI runtime and its apps require iOS 17 (the runtime's `@Observable`). The runtime builds for the
  simulator again (`Appearance` is main-actor, `BloomThemeData.colorPresetRegistry`), `.frame(minHeight: .full)` and
  `NavigationLink(route) { … }` are drawn, and its test suite compiles.
- Android: `Menu` and `SettingsSelect` open as a glass panel anchored to their control (grown from it, closed by Back, a
  press outside or a row, the select's current choice checked) instead of a bottom sheet; a list of more than 12 choices is
  still a sheet.
- Android host: `Menu` is Bloom's glass menu (the lens engine's overlay: the panel grows out of the trigger, with its
  refraction and jelly) on API 33 and up, and the anchored panel before; `Item`, `Section` and dividers are read as its rows.
- Android host: `SettingsSelect` opens its choices on the glass menu, the current one checked, where the device draws it.
- Android's and iOS's glass and scrim read `spec.glass` (ADR 0015), the numbers the web's `--glass-*` and `--scrim-*` are written from:
  `runtime/web/scripts/dom/generate.ts` writes `GlassTokens.generated.kt` (the recipes, veils, rim and ring, blur, scrim) and
  `GlassTokens.generated.swift`, checked by `--check`. On Android a glass is veiled in the theme's background (20 % light, 12 % dark; a
  tinted glass in its colour at 72 %) instead of white, the ring and the rim's side light are the tokens', and the scrim is one colour at 73 %
  over the window blurred 27.4 dp (the CSS 16 px), with no separate black dim (`bloomBackdrop(progress)`). On iOS the glass is never clear
  (regular, veiled the same way) and `BloomBackdrop` is the same scrim, with no `dim`.
- Kotlin: a paging `VirtualList` at rest also composes the page two away against the last swipe,
  once the page two away in its direction is ready and the list has rested for a second. A swipe
  back then finds its page composed. While the list moves, that work waits.
- Kotlin: a paging list's videos are warm (their decoders prepared, paused) around the page it rests
  on, not around the nearest page mid-swipe. Their decoders now change after a settle, never in a
  frame of the swipe.
- Kotlin: where a scrolling tab strip scrolls to show its chosen tab is `tabRevealOffset`
  (`TabsReveal.kt`, no Compose), held on the JVM to Bloom's Tabs `revealTrigger` (centred, clamped
  at 0 and at the scroll's end) by `scripts/tabs-reveal-conformance.sh`, which the JVM programs run.
- The visual parity harness draws the app's root in a case's `preset` and `scheme`, so its toolbar and bottom bar are drawn in
  them too (cases that agree share an app); `suggestion-deck` is measured against the design's current capture.
- Bloom has one backdrop on Android (`bloomBackdrop` and the window's blur, a sheet's dim): the media viewer, a dialog's card (`DialogHost`) and a navigation sheet draw it in place of scrims of their own (0.92, 0.7 and 0.4 black), and a matched sheet's backdrop fades on its own (`SheetGeometry.FADE_MS`) instead of following the card's morph. `overlay_backdrop.rs` holds every overlay window to it.
- A story's stickers are drawn at their author's pinched size and a styled text at its size (`StoryOverlay.scale`, scaled by the
  card's width over 360 in the viewer and in `StoryPreview`), and a print develops when the phone is shaken (`.onShake`) as well
  as on a press held; its hint says "Shake to reveal" on Android and iOS, "Press and hold to reveal" on the web.
- A `VirtualList`'s rows are as wide as the list (the column the screen gives it) on the DOM, as on Android: the 664 px cap the
  stylesheet put on every row is gone, so a grid of media spans a wide page. `.contentMaxWidth(n)` is a list's own reading column,
  every row at most `n` and centred, on the DOM and Android (a chat's: `.contentMaxWidth(664)`).

### Performance

- `bloom check`, `bloom build`, `bloom test` and the dev server's compiles read each file's stamp, each package's manifest and each directory's `.bloom` files once (`bloom_lang::freeze_files`), not once per compile: every compile stat-ed every file of a package laid out by folders again. A check takes at most two threads (each thread reads every imported module's signatures into its own caches, so more threads repeated that read). Gemies' cold check went from 19 s to 11 s (its modules from 11.8 s to 6.1 s), Mention's from 32 s to 20 s (its modules from 20.1 s to 11.0 s), with a fraction of the CPU time.
- The Android runtime no longer recomposes the screen for what its chrome measures. A bottom toolbar's height (a composer growing, the keyboard it rides) reaches the scroll's end through `ChromeInsets.reserve`, a function read in layout and draw blocks (`ScrollView`'s spacers and `safeAreaInset` slot, `VirtualList`'s content padding, the optical edge, the suggestion deck), instead of a state read while composing in a static composition local; a sheet reads the keyboard's and the navigation bar's room in layout instead of composing with them every frame of the keyboard's rise.
- A skeleton's shimmer, the typing dots and the refresh arc read their animation in the layer or the draw scope, not while composing: they no longer recompose on every frame.
- A message bubble, an AI chat user message and an avatar's initials disc are one layout modifier or a plain `Box`, not a `BoxWithConstraints` subcomposition each.
- `RecomposeProbe` (`adb shell setprop log.tag.BloomRecompose VERBOSE`) logs each run of the chrome's and the scrolls' bodies, and `crates/native/scripts/perf-chrome-device.mjs` reports frames, janky frames and those recompositions for a chat-shaped screen.
- `KeyboardOverlay` reads the keyboard's and the navigation bar's room in its frame's layout and draw instead of passing numbers read while composing; `ImageMessage` lays one photo or an album out in one `Layout` instead of a `BoxWithConstraints` per message. `Environment.safeArea` keeps its semantics (read while composing, the keyboard in it) and is documented; `Environment.safeAreaReader` gives the same insets read each time a property is asked for, so a layout or draw block follows the keyboard without the view recomposing.
- `crates/native/scripts/perf-pixel/perf-pixel.sh` measures the same session's frame times (`dumpsys gfxinfo`) on a real phone for a base and a perf apk; it is ready and has not been run on one (its README says how to build the apks under their own applicationId).
- The Cargo dev profile is optimized (the compiler's crates at opt-level 2, their dependencies at 3): the `bloom` of `cargo build` checks Gemies cold in 19 s instead of 73 and builds Mention's web page in 14 s instead of 55; `bloom dev web` starts Gemies in 9 s. An edit of the compiler still relinks in about 3 s.
- `bloom build web` keeps what it compiled (`.bloom/cache/dom/`, with what `bloom check`'s web pass compiled): a module whose text and whose imports' texts are unchanged is not compiled again. A second build of Mention takes 1.2 s instead of 14 (55 s on an unoptimized compiler), Gemies' 0.9 s instead of 8; the page is byte for byte the one a clean build writes.
- A binding module imports from its JS package only the names it reads (no more `import * as`)
  and exports each binding, so a bundler's tree shaking drops the bindings nothing reads and the
  package code behind them. A screen built from `Data.bloom`'s models alone no longer keeps Bloom
  Data's query engine.
- A web build writes each locale's strings to a file of its own (`locales/<locale>.<hash>.json`, `en`'s and the language's strings folded in) instead of every language in the entry. The page's head asks for its locale's file (the one the app last preferred, else the device's) while the entry loads, and the app is drawn once it is registered; `Locale.prefer` loads another on demand and redraws. Mention's entry went from 5.9 MB (1.13 MB in Brotli) to 2.3 MB (608 KB), Gemies' from 1.98 MB (421 KB) to 1.32 MB (322 KB).
- A web build serves the faces an app packs (`App(fonts:)`, TrueType or OpenType) as WOFF2, encoded once with bun's Brotli into `.bloom/cache/fonts/` (the tables as they are; a collection is served as it is). Gemies' faces went from 1.39 MB to 541 KB, its Inter from 880 KB to 367 KB. The dev server serves them as they are.
- The VS Code extension walks the workspace for its packages at most every few seconds, however many of its tools ask on
  a save (the routes view, the tests, the catalogs).
- A web build loads each `import lazy` view once the page is idle, after the route screens (`preloadViews`, not when the person asked to save data): a sheet, a dialog or a settings page leaves the first load and still opens on its content, never its placeholder. A view already drawn or preloaded is not asked for again.
- `bloom build web` puts each route's screen of an app with file routes in a chunk of its own (`$lazyView`, `route-views.ts`): the entry loads the views of the routes the page's address draws with the string catalog and mounts once both are there (the first frame is the screen, as before), the other screens load once the page is idle, and a chunk a newer deploy took away reloads the page once. The page asks for the chunks its entry imports, and the root route's, with the entry (`<link rel="modulepreload">`), so none waits for the file that imports it. `bloom dev web` is unchanged.

### Documented

- The package description and keywords present Bloom as a declarative language for apps (Android and web today) and label the React Native kit and the `react` target as a legacy runtime. No name, version or export changes.
- The toolbar contract (`docs/toolbar-contract.md`): Back is the router's on the DOM and Kotlin (a screen never declares it; `.onBack` intercepts, `dismiss()` leaves), a top button comes and goes with its context, the bottom island folds with the FAB (the DOM; Kotlin's tab bar does not fold yet), and the top toolbar and a docked strip read as one bar.

### Fixed

- On Android `.allowsHitTesting(false)` lets touches through to what is behind the view and to its parent's gestures, as SwiftUI's and
  the DOM's `pointer-events: none`: it consumed every touch on its way down, so a full-size view that took none (a story's drawing over
  the editor's canvas) blocked every view under it and its parent's drags. A child with presses of its own still takes them.
- BloomSocial's emoji slider sticker takes a drag on its track only where the reader can slide it, so on an editor's canvas the canvas
  moves the sticker.
- Android: a `ButtonGroup` and the `ChromeButton`s in it share one control size (`chromeControl`: 44 in a top toolbar or a floating bottom
  toolbar, 36 elsewhere). Outside a toolbar the group was 36 high around 44-wide glyph segments; a group of one is now the button alone.
- Android renders the language button's `circle`, `pill` and `fit` shapes. Icon-only circles use the control's diameter and keep their accessible press target.
- `compile-apps.sh` on the owner's machine runs one Android compile at a time: it takes the machine's lock (`.android-build/android-check.lock`, shared with Gemies' and Mention's `check-bloom-against-origin.sh --android`; a dead holder is reaped, a wait longer than `ANDROID_CHECK_LOCK_WAIT` minutes fails with who holds it), keeps its apps in `.android-build/android-check/Bloom-apps` so Gradle compiles incrementally, and uses one warm Gradle daemon with a fixed heap (`ANDROID_CHECK_GRADLE_HEAP` 4g, `ANDROID_CHECK_KOTLIN_HEAP` 6g). Concurrent pushes compiled at once in one shared Kotlin daemon and died with `GC overhead limit exceeded`. CI keeps a temporary folder and no daemon.
- On Android, `TextEditor` measures explicit rows with the current font, grows to its `autoResize` limit and scrolls longer drafts without discarding line breaks. Placeholders and disabled editing are supported.
- Android grouped sections draw the selected row separator, including an inset line and rows without spacing.
- Android: Kotlin the backend wrote and kotlinc refused, found building Gemies: a trailing closure fills a view's `View` prop
  (named, never positional after a named argument); a closure that returns a view is a composable lambda that draws it; a
  field a parameter's label shadows (`collections filed:`) is written `this.collections`; an `if let` in a class's `init` is a
  `when`, so its branches assign the `let` fields; a dictionary entry's looser operand (`a ?? ""`) is in parentheses beside
  `to`; an `Int` passed for a `Double` is converted; a route that is a catch-all alone types its list; a standard library
  view (`QRCodeView`) sees the UI runtime. `FollowButton`'s `.size` is its own `FollowButtonSize`, and the glyphs Oxy's
  account menu, BloomUI's Sidebar and Gemies' message actions draw are in the Android set.
- On Android a menu's corner sits on its trigger's matching corner even when the trigger is closer to the window's edge than the
  16 dp margin (a toolbar button 12 dp from the edge): `glassMenuLeft` allows the trigger's own edge, so the morph grows out of the
  button and closes back into it, as on the web. Its numbers run on the JVM (`scripts/glass-menu-placement-conformance.sh`).
- Android: a `Menu` whose trigger is a glass button (a composer's `leading` slot, a toolbar) no longer stops the app with "layouts are not part of the same hierarchy".
- Android: an `@Observable` class's `var` with no value of its own, which its `init` writes (`var collapsed: Bool`), is
  snapshot state from that first write (`BloomInitState`), where the Kotlin backend reported it.
- Android: a stack's screen is painted with the preset's `card` in the dark scheme (as React Native and the designs do), not its near-black `background`.
- Android: the pull-to-refresh disc of a refreshable `ScrollView` or `VirtualList` comes down from the screen's top room
  (`ChromeInsets.top`: the status bar and the floating top toolbar, the whole toolbar too when it overlays the content or a cover
  runs under it), the room the list keeps its first row clear of, and rests 24 below the toolbar's foot; what of it is still
  above that line is clipped, so it is never drawn under the toolbar's glass. It came down from the list's own top, under the
  status bar and the toolbar, and was hidden (Mention's feed and profile). Its place is `refreshDiscTop` and `refreshDiscHidden`
  (`RefreshPlacement.kt`, no Compose), held on the JVM by `scripts/refresh-placement-conformance.sh`. The web's `.refreshable` draws
  no disc yet (the document does not stretch, and the modifier is kept but unused), so it has nothing under its toolbar.
- On Android, what a list or a pager changes recomposes only what reads it. A `.task(id:)`'s id and a `.documentTitle`'s title are read in
  scopes of their own (`BloomTask`, `BloomDocumentTitle { … }`), so a state they read (a pager's page in front) no longer recomposes the
  whole view that declares them; a list's rows are handed equal, stable values when their items are equal (`VirtualListRow` and `KeyedRow`
  are `@Immutable` data classes), so Compose skips the rows when the list recomposes; and a pager's page reads whether it is warm through a
  derived state, not the page in front itself.
- Android compiles what Mention's newer screens write, each form now a Kotlin golden that kotlinc builds: `if let _ = v` (a statement, a value, a clause); a `Dialog`'s `.buttons([{ label, color, onPress, disabled, loading, shouldCloseOnPress }])` (one under the other at its full width, the DOM's actions row); a glyph given to a method (`slot.icon(.quillPen)`); `self` in a class's `Task { }` (`this@Class`, not the coroutine's scope); a closure that gives nothing back keeps its `if` and `switch` as statements (a `Task` in one is no longer a `Job` value); `ScrollView`'s `.refreshable({ refreshing, onRefresh })`; `.accessibilityState({ checked })`; `Segmented($x) { Option… }`; `Text`'s `.italic()`; `TextField`'s `.prefix("@")`; `TextEditor`'s `.description(…)`; `.accessibilityHidden()` with no argument; `.animation(.fade, v)` (Bloom's named motions as timings, `Motion`); an app's `iconSize` token as an `Icon`'s size; another file's `defineTokens` table as a `.leading`; two files' views of one name called by their labels; `VirtualList`'s `.estimatedItemSize` and `.headerFitsContent` (nothing to do in a lazy column); a top-level `Color(light:dark:)` read in the composition; R8 told about LiveKit's `JniZeroJni`, which its AAR names and does not ship.
- The checker reports a member a `JSONValue` does not have (`value.double`: B0205, with the read it meant), which read nothing on the web and was no member on Android.
- `scripts/compile-goldens.sh` finds the repository again (and compiles the `Animation` module the goldens play), and `jvm-programs.sh` its Cargo manifest.
- Android has the glyphs Mention's and Gemies' settings lists draw (`shoppingBag3`, `earth`, `palette`, `accessibility`, `listUnordered`, `heart`, `settings6`,
  `bankCard`, `dashboard`, `database2`, `lightbulbFlash`, `terminalBox`, `computer`): each was `Unresolved reference` in the generated Kotlin of a settings list.
- Every tab glyph of the Android set that has a filled twin in Bloom's icon sources selects as it (the bar swaps a tab's outline for its fill): `chat3`, `camera`, `gift`, `mapPin`, `megaphone`, `music2`, `pushpin`, `search`, `time` and `user` had no `*Fill` glyph in the set and drew the same outline selected; a test holds the rule.
- On Android, `.textAlign`'s type written as a value's (`-> TextAlign`) and its tokens as values are the runtime's `TextAlignment`: a story
  overlay's caption alignment (`storyOverlayAlignment`) failed the Android build.
- Android renders a text view’s `.testID()` as a Compose semantics tag, including when the text grows or has padding.
- Android: a screen's `.underlay(…)` is drawn across the whole window, under the status bar and the display cutout (a strip of the page colour showed there).
- A `bloom.json` package: a top-level folder's loose files (`state/*.bloom`, `conformance/*.bloom`) are its folder's module, as ADR 0012 says, when the package's root also holds files (the app, or the library's own module). The root's directory, `.`, counted as deep as a top-level folder, so the root took those files.
- A `path:` dependency resolves as Node and Cargo resolve one: from the real directory of the package that names it, symlinks followed. A package reached through a symlink (`Mention/.worktrees/oxy -> ~/OxyHQ/oxy`) finds its own relative dependencies (`"BloomUI": { "path": "../../../Bloom/ui" }`) beside where it really is, not beside the link, and the same package reached two ways (directly and through another package, or through two links) is one package.
- A `BottomBar` tab's `.badge(…)` written from state (an unread count) follows it on the web: the mark comes when the badge does,
  follows its count and goes at none, and the tab's spoken name with it. It was read once, so a badge that was none when the bar was
  built never showed (Mention's Activity count).
- A button in a `ButtonGroup` is drawn in the group's ink (the text colour) with no body of its own whatever its style and tone,
  as Android's segment is: a Button with no style of its own drew the solid palette's white ink on the group's glass (Mention's
  Share and Save faded to nothing), and the video controls' segments drew in the accent instead of white.
- A button over a view of the program whose body is one icon (`Button(PhoneGlyph())`, or a view of such a view) is an icon-only button on Kotlin, as when it holds the `Icon`: the glyph follows the size table (24 at `xl`), not the text one. `Button` has an explicit `.iconOnly()` for any other content (an icon in a stack), on Kotlin and the DOM, where the table also reaches the icon at any depth.
- `bloom build android` links the standard library's `Concurrency` into an app that names `Task`,
  `TaskGroup`, `AsyncStream` or `sleep(for:)` (before, Gradle failed with `Unresolved reference
  'Task'`), and the Kotlin backend calls a static function of an applied generic type
  (`AsyncStream<Int>.make()`) by its lowered name.
- Android text respects the system's nonlinear font size settings when resolving a type ramp's line height. Consecutive lines keep the leading specified by the ramp at larger accessibility sizes.
- On Android, views inside a `ScrollView` now follow that scroll with `.scrollLinked`.
  The scroll’s graphics layer updates throughout the gesture, including when scrolling back.
- `bloom build android` links every standard-library module the app imports (`KeyValueStore` of
  `Storage`, `Pasteboard`, `Data`, …) and what those need, not only JSON and HTTP: an app that read
  `KeyValueStore` compiled in `.bloom` and failed in Gradle with an unresolved reference.
- Android islands use the Lens engine selected by Expo autolinking, including when Bloom installs it
  as a nested dependency. Standalone builds and apps that exclude Lens retain their compiled engine.
- A native SwiftUI control applies interactive Liquid Glass to its complete face so its tint, label and shape follow a held press together. Older Apple systems, Reduce Transparency and increased contrast keep the solid theme material.
- SwiftUI bottom sheets centre and cap their width and height in wide windows, reflow when resized, and scroll overflowing content. A downward drag dismisses from the handle or the top of a scroll, and an interrupted swipe restores the sheet.
- A use of a deprecated or unavailable declaration (B0951, B0952) that names no replacement now carries a help line too: stop using it, or write what its `@available` message points to.
- B0813 for a package dependency named like a target points at both and, for a package on disk, says to
  name the dependency something else (its label is only for `dependencies:`).
- Calendar day comparisons use the dates’ original year, month and day, including years before 100.
- A screen with a top toolbar draws its content from the window's top: the stack's screen no longer pads the
  status bar around it, so with `.scrollEdge(.none)` the rows scroll through the status bar and the transparent
  toolbar, and with Bloom's scroll edge (the default) the page's colour is solid over the status bar. The first row
  still starts below the toolbar (`ChromeInsets.status` is the status bar's part of the room), and
  `Environment.contentInsets` does not count it twice. `crates/native/scripts/chrome-behind-device.mjs` measures
  the rows behind the toolbar, the status bar, a composer in the bottom toolbar and the navigation bar's strip.
- A web bundle with a `@Query` or `@Model` view no longer carries SQLite. The standard library's
  `models.ts` required expo-sqlite and BloomData's SQLite persister itself (behind a runtime
  check, which Metro cannot see), so they and expo-sqlite's devtools hook were in the web boot
  chunk (+16.8 KiB on Mention with its `@Query` files). The durable store is now `data-store.ts`
  on Android and iOS and `data-store.web.ts` (none) on the web; its SQL helpers are `data-sql.ts`.
- A build registers the string catalogs of every package the app depends on by `path:`, not only the
  app's own `locales/` or `Resources/Localizable`: a dependency's screens (oxy's sign-in dialog) show
  their translations instead of falling back to English. The catalogs are merged by locale and key on
  the web, Android and iOS; the app's entry wins over a dependency's, and a nearer dependency's over a
  farther one's. `bloom dev web` rebuilds the page when a dependency's catalog changes. The iOS project
  now carries the catalogs (`App/bloom-localizable-<locale>.json`) and registers them at launch, as the
  Android project does.
- `bloom dev web`'s modules are linked by a test: a named import a served module does not export (the break that stops a whole page in a browser) fails `crates/bloomc/tests/dev_web_links.rs`, with the importer, the name and the target.
- Compile `.accessibilityHidden` on web views, including when its value changes with the view's state.
- A file of a package the app depends on by path sees the standard library and BloomUI's nodes as the app's own do (it was checked
  with neither, so `VStack(alignment:spacing:)` and `Codable` failed in a library's module), using the app's copy of the library.
- A view with its own `init` is no view with a handle (`B0960 … a view with a handle` for `public init() {}`).
- The DOM draws `.tabBarStyle`, `.replacesBottomBar`, `.navigationBarBackButtonHidden`, `.offset` and the top toolbar's `.titleVisual`,
  `.titleLayout`, `.titleAppearance` and `.titleReveal`.
- `Image("name")` draws the picture the app packs under that name (`App(resources:)`), served from `resources/<file name>`.
- The DOM's page fills the window when the app's root is a ZStack of the shell and what floats over it, and the shell fills the stack.
- A composer takes its column's width, a badge in a `VStack(alignment: .center)` is centred, and a stack laid over another view
  takes no touch where it holds nothing (a full-size band no longer blocks the screen under it).
- A plain button on the DOM draws no material (it painted the page's colour as a disc behind its glyph: every "…" of a chat row was a dark circle).
- A message's own actions are drawn under a finger and appear under a fine pointer when the row is hovered or focused.
- A top toolbar's `.titleAppearance(.capsule)` is a hairline pill round the title's text (not round the avatar above it); the title's text is
  its own element and ends in an ellipsis.
- A `VirtualList` row sits in a block named by its item's `id` (or key), so `.scrollPosition(id:)` finds it: a chat opens on its last message, on
  the first show at once and afterwards by a smooth scroll, and a list under a floating bottom toolbar ends above it.
- A chat's incoming bubble is the card in the light scheme and the popover in the dark one; the content card's dark fill is the theme's card.
- The expanding pill composer's bar fills the card it is in on the DOM, so the field takes the room between the add button and the
  actions (the microphone and send were against "Ask me" once the card became a column aligned to the start). Measured at 1280 and
  390: the pill is 52 high with 36 controls and an 8 inset, radius 28 folded and expanded.
- Floating chrome on the DOM is one size from one variable (`--bl-control-floating`: the scale's `md` under a fine pointer, `lg` under touch):
  a toolbar's back button, search toggle and search field, and glass buttons, no longer mix 36 and constants of 44.
- A composer's editor is at least the scale's `md` beside its buttons.
- The control-sizing guide has the measured table of the DOM against Android.
- `bloom dev web` served a page that died on `SyntaxError: Identifier 'RiLink' has already been declared` when a file named a
  glyph by token (`let g: Glyph = .link`) and drew the same glyph by its component (`Icon(.link)`): both routes import it
  from the DOM's glyph table, and a bundler forgives a name declared twice where the dev server's ES modules do not. A glyph
  the file imports is now imported once.
- The standard library's native-module bridges (`NativeBloomVideoBridge`, which imports `Embed` from the language's root and
  `codegenNativeComponent` from React Native) bundle and serve on the DOM like React itself: stubs nothing calls.
- The DOM runtime's own TypeScript is erasable (`bloom dev web` serves it through the eraser, which has no parameter
  properties): `agent-avatar-bav.ts` and `video.ts` declare their fields.
- A view whose props all have a default is drawn with `()` without crashing (`Cannot read properties of undefined (reading 'showBorder')`): its function takes `{}` when it is given nothing.
- `deck-drop.ts` declares its fields (no parameter property), and a jest guard (`erasable.test.ts`) fails when any file of the DOM runtime has one: `bloom dev web` serves the runtime through an eraser that has none.
- A text with `.lines(n)` / `.lineLimit(n)` on the DOM ends in an ellipsis inside a column that aligns its children to the start (it was
  as wide as it was long and the sidebar cut it off); it is held to its column's width and may shrink in a flex row. A chip's label and a
  badge truncate the same way.
- On the DOM, a function that returns a view and is declared outside any view (`func mark(…) -> View { Avatar(…) }`) draws its nodes with the runtime's, as a view's body does. It imported the React kit's names from the language's `/core` entry, which the DOM answers with its token table, so the module did not link and the page did not load.
- `bloom build web --renderer dom` builds an app in an empty directory: `@oxy.so/bloom-language/text` is the
  compiler's own copy (no `node_modules`, no symlink), `KeyValueStore` and the other stores keep their
  values in `localStorage` (the native modules' TurboModule specs are `null` on the web), a reached `X.bloom` is built from its `X.web.bloom` alternative, and
  the `Resources/Localizable` catalogs are registered.
- A view's own functions that give a value back (a view, a lookup in a model) read the `@Observable` models of its members through their
  observation, so the screen is drawn again when the model changes (a gemie's chat opened by its address stayed a skeleton: the gemie was
  looked up once, before the lists arrived). A member's model is observed right after the member that holds it.
- A bubble beside a Spacer is as wide as it needs (up to its maximum) and the Spacer takes
  the rest; a screen whose body is a ZStack is the screen's size, so a long list scrolls inside it; a bottom toolbar keeps 12px under it.
- DOM: an `@Observable` model held in a `@State` is observed right after its member, so a view method the body draws (`func status() -> View` reading `model.loading`) reads it through the observation and what it drew follows the model. Mention's Clips stayed on its skeleton after its first page had landed.
- `bloom dev web` resolves an import of a file that has only platform alternatives (`app/_layout.web.bloom` and `_layout.native.bloom`) to its web file.
- A missing catalog key (B0840, B0841, B0843) names the folder the catalogs are read from (`locales/` or `Resources/Localizable/`).
- On the DOM a pushed screen with `.title` and a view that is not a scroll draws its body under the toolbar,
  not hidden by it, and the page has the window's height to fill; `.frame(maxWidth:)` leaves a column
  centred on a wide page; a route enum whose cases hold no values reaches the program as names, as the compiler
  emits it (`navigationPush("detail")`).
- A collapsed search's toggle in a top toolbar draws its magnifier on the DOM (the glyph was 0 by 0: its size came from a variable set only
  under a text field's own clear and reveal buttons).
- The DOM's reveal drawer draws the web's panel layout: the page in the sidebar's colour, the content a rounded card (24px, 12px
  margin) in a lighter fill, docked beside the 260px sidebar from 1024px and sliding over it below, the tab bar inside the card.
- A scroll region fills its column, and a stack holding a view that fills the width or grows fills its column (a sidebar's rows and the
  three buttons under its title now take its width).
- A glass button that asks for `.size(.lg)` is the large button (44), so a row of glass and solid large buttons is one height.
- The shell docks its sidebar from 768px (it was 1024px), and the bottom tab bar of a `NavigationStack` inside it is for the compact width only:
  docked, the sidebar is the navigation and the card takes the space the bar left.
- A view's own function that returns a view subscribes the view to the `@Observable` models it reads, so a sidebar built at load shows
  what arrives later.
- A bare tab bar floats over its screen, so the screen's underlay reaches the bottom edge, and what sits at the bottom of a screen keeps
  clear of it; the drawer's card carries a shadow while it is slid over the sidebar.
- The welcome deck's open card has the ornament over the title and a small outline action pill (the web's `alia-welcome`).
- The web's emitted TypeScript type-checks again (the compiler's `tsc` gate over every emit fixture), and several of the
  errors were wrong code at run time:
  - `.accessibilityState(checked: on, …)` hands each state on its own, so a state read from a prop or a `@State` is set;
    a whole-record getter set none.
  - `VirtualList(people, renderRow)` calls the row function with the item, and `VirtualList(xs.enumerated()) { i, x in … }`
    hands the runtime the list itself; both got the runtime's `{ item, index }` row or an `[i, x]` pair.
  - A view's `if item.origin == "server" { … } else { … }` reads the narrowed TS union member in each branch (it read an
    undeclared `item`), cast to that member; a narrowed `@State` (`selected != none`) and a `match` case's bindings are
    cast the same way, since a branch is a function of its own where TS does not narrow.
  - In a handler, a `.task`, `.onChange` or `effect`, an `if let`/`guard let`/`match` on a prop or a state binds the value
    it read once (`const $t0 = props.id`), so a later read (after an `await`) is that value.
  - `@Environment(\.contentInsets) var contentInsets` imports the runtime's getter under a name of its own; a view whose
    body is one function call returns its nodes (`$nodes`); a prop whose default is `none` reads as it is; a view's props
    default to `{}` only when every prop key is optional; a generic member function is not annotated with its
    witness-less type; declarations import `Observable` and `EnvironmentKey` from the DOM runtime.
- On the DOM, a ternary of two views as a child (`c ? Text("a") : Text("b")`) is the branch
  `if c { … } else { … }` is: it switches when `c` changes. It was drawn once and kept its first
  view.
- On the DOM every closure names each wildcard parameter on its own: `.onChange(of:) { _, _ in … }` (and a builder's, a list row's or a tuple closure's `_, _`) was `(_, _) =>`, which JS refuses ("Duplicate parameter name not allowed in this context"), so the page or its hot update failed to load.
- `if let` of a TS value Bloom does not map is tested for `null` in a view's body too:
  `if let target = movedProfileHref(…) { Redirect(href: target) }` of a TS `Href | null` drew
  `Redirect` with `href: null`. In Mention's `[username]/_layout.bloom` (a `Layout` hosting `Slot()`
  in its profile frame) every federated profile redirected to nothing and never rendered on the web.
- The Kotlin backend applies a modifier chain on a conditional view to each branch
  (`(c ? Text(a) : Text(b)).font(.headline)`); before, it wrote the chain as Kotlin calls on the
  conditional, which does not compile.
- The Kotlin backend draws `ForEach(items) { item in … }` in a view builder as the `for` loop the
  checker lowers it to; before, it reported `this expression as a view is not supported`.
- A `VirtualList` inside a view that scrolls (under other views in a screen's stack) no longer crashes the
  app on Android: it is a column as long as its rows there, and lazy only where it has a height.
- A `let` of an optional type that a class's `init` assigns compiles on Kotlin; it was written with a `= null`
  default and Gradle refused the assignment (`'val' cannot be reassigned`).
- The Kotlin backend draws `.safeAreaInset(edge, view, spacing)` on a `ScrollView`: the view is pinned at the
  edge and the content is inset by its measured height. Before, the call compiled and Gradle failed with
  `No parameter with name 'safeAreaInset' found`; the same modifier on another scroll, and `.safeAreaBar`,
  are now reported by the backend.
- Building the compiler from source on macOS now installs the native Node addon and CLI from Cargo's release output.
- A package on disk (`.package("Kit", path: …)`) is built by the web build and run by `bloom test`: each
  file is written at its path from the nearest directory that holds the app and the library, so the relative
  imports between them still resolve and nothing is written into the library.
- `bloom-native emit` loads the library modules the program imports, not every module of the library.
- The standalone page's root keeps `page.css`'s minimum height (the window's): the reset that lets it shrink inside the status line's grid applies only while the status line shows. Before, every page's root could be shorter than the window, so a short screen or a full-height one (Mention's Clips) stopped halfway.
- SwiftUI preserves explicitly keyed scalar rows when reordered and draws fractional borders at their requested width around rounded controls.
- SwiftUI views accept typed `Color` inputs for foregrounds, backgrounds and borders. Explicit sRGB and hex colours retain their alpha, and semantic roles follow the local theme.
- A frame can combine a relative width with a measured height, or a measured width with a relative height.
- On a press target with an optional long press, holding fires one action and VoiceOver activation fires the tap action.
- Native text and controls resolve the PostScript name of Bloom’s bundled Inter face so their metrics match React Native when it registers the public font alias.
- `bloom test` (and every DOM build) of a package that depends on another by `path:` resolves the DOM runtime in the
  dependency's files too: the dependency's own `tsconfig.json` (a package that also ships TypeScript, oxy's core) is no
  longer copied beside its files, where it hid the build's `paths` from them (`Cannot find module
  '@oxy.so/bloom-language/dom'`).
- `bloom test` loads React's packages and the language's React root (`@oxy.so/bloom-language`) as the DOM bundle does, as the module that throws only when called, instead of whatever an installed React package is: a test whose modules reach the standard library's native bridge (`NativeBloomVideoBridge`) no longer fails to start (`Cannot find module './confirmation-host'`, `Cannot find package 'react'`). The bundle and the test share the one stub.
- `bloom build web --renderer dom`: the page's `index.html` loads its stylesheet and entry from the base (`<base href>` and absolute
  `/bloom.css`, `/entry.js`), so reloading on a deep route (`/agents/p2`) no longer asks for `/agents/bloom.css` and gets the page back as
  the script (a blank page). `--base /path/` (`/` by default) serves the whole app, its routes, fonts and pictures, under a subpath.
- An address the app has no route for draws a "Page not found" screen (with a link to the start) and keeps the address.
- A page whose entry fails to load or throws before anything is drawn shows a message, and the `#bloom-connection` live region says so,
  where it was blank. `bloom run web` serves the page for any address that is not a file.
- A web build (`bloom check`, `bloom build web`, `bloom dev web`) refuses (B0960) a modifier in a `.when(…)` variant the DOM's recorder does not record: one outside the spec's variant list (a settled condition's `v.accessibilityHidden()`), `.shadow` and `.childSpacing` (which the DOM draws on no chain), and a live condition (`.hovered`, `.md`) inside another variant. A variant inside a variant under a settled condition (`v.when(on) { w in … }`) compiles to the recorder, its trailing closure included.
- `.when(c) { v in … }`: `v` is the view the variant is on, so the variant's modifiers are checked
  as the chain's own. Their tokens are read (`v.opacity(.half)` no longer fails with B0212, and
  `v.frame(minHeight: "384")` reaches Kotlin as `Space._384`, not the string `"384"`), and a value
  a token parameter refuses outside a variant (`v.padding(4)`) is refused inside one too.
- The pill composer that expands on focus keeps one add button docked at its foot (it was drawn twice, fading between two places), the mode control fades in after it, and the Android bottom toolbar that follows the keyboard no longer drops through the app's tab bar when the keyboard leaves.
- The chat islands' action (the voice, send and stop buttons of `PortableMessageAction`, a glass circle `.frame`d to the capsule's height, 52) is a circle of that size on Kotlin in all three states: the glass followed a radius of its size's rung (a rounded square 13 px off the circle at 52). `composer-islands-device.mjs` reads the action's edge in the three states, and a jest test the DOM's 52 circle.
- The pill composer is a capsule when folded and a 28 dp rounded rectangle when it has focus, on Kotlin, Swift and the DOM: its card took `.corner(.xl)` (20 dp), which read as a rounded rectangle at 52 dp high. `.corner(.xxxl)` clamps to half the height, so the radius follows the card's height with no step (React Native's is `9999` folded and `26` stacked).
- A `Composer` holding files (`attachments`) with an empty draft draws send, not the microphone or the app's empty action, and send is enabled: the standalone bar takes `hasAttachments` from the option, in the pill and in the chat layout, on Kotlin and the DOM (removing the last file brings the microphone back). The iOS emitter reports `attachments` as before and passes `false`.
- `bloom dev web` serves a member chain narrowed present (`if a?.id != none { … a?.id == b … }`, written `a()?.id! === b()`) as JavaScript: the type eraser drops a `!` that closes an optional chain (`a?.id!`, `a?.next?.code!`, `a?.f()!`, `a?.[0]!`), which it printed as written, so the page stopped at a SyntaxError.
- `bloom dev web` serves a script of `public/` (`.js`, `.mjs`) as `text/javascript`, a `.txt` as `text/plain` and an `.xml` as
  `application/xml`: under `nosniff`, a browser refused to run a `public/` script it was sent as `application/octet-stream`
  (an app's own `sw.js`, a page the app frames).
- DOM: a closure given to a call is read by it now, as a trailing one is: a view's prop like
  `fullScreen: routes.contains(where: { pathname == $0 })` is a getter read where the view uses it, not a value read while its parent builds
  it, which made the parent's region (Mention's whole shell) build again at each change of the pathname.
- On the DOM, a closure that builds a view outside any view (a row's `icon: { _, size in Icon(glyph).size(size) }` built by a plain function, as BloomUI's `SidebarNavItem` takes it) draws the runtime's nodes: it imported the kit's `Icon` beside the runtime's, a duplicate import that stopped the page.
- On the DOM, a `let` in a view's body computed by a closure called where it stands (`let loading: Bool = { if case .loading = load { return true } else { return false } }()`) follows what the closure reads, as one computed by a closure passed to a call does; it was read once, while the view was built.
- On the DOM, the name an `if let x = v` binds keeps the value the arm was drawn with once `v` is none (`$unwrapped`): whatever still runs in the leaving arm (a cleanup, a task's cancellation, a closure called after) read `x` as `undefined`, so a child typed as holding a value crashed on its first field as the branch unmounted.
- On the web, a view that reads an `@Observable` model through another model's member (oxy's `account.phase`, which reads `self.backend.session.isAuthResolved`) draws again when that inner model changes, as Swift's `@Observable` tracks it: such a read of a `var` is `model.$get(field)`, which subscribes the computation it runs in. The Oxy account button had stayed on its skeleton after the session resolved.
- On the web, a view's `if` whose test needs a temp (an enum with a payload compared: `account.phase == OxyAccountPhase.resolving`) reads it inside the branch's own getter: the temp was read once before the branch, so the branch never changed.
- The web draws again what reads an `@Observable` model no view local holds: `Store.shared.unread`, `Live.shared.inbox.unread`, `Store.shared.hasUnread` (a computed property) and `Store.shared.label(…)` (a method) read inline in a view's body, a modifier's argument or a body `let` are a reactive region, so the `$get` they read subscribes them, exactly as `let store = Store.shared; store.unread` does. Before, the region was decided by the view's own locals alone, and an inline singleton read was drawn once (an unread badge that never moved). Kotlin already recomposed them (snapshot reads); both have regression tests.
- A function's declaration (`.d.ts`) declares a parameter with a default that comes before a required one as taking `undefined` (`apiURL: string | undefined, clock: () => number`), as tsc does. It was optional (`apiURL?: string`), which TypeScript refuses ("A required parameter cannot follow an optional parameter"), so `--lib` stopped at the standard library's `HTTP.d.ts` (`HTTPClient.stream`) and at oxy's `OxyWebHost.init`.
- `.environment(\.k, value)` takes the environment key `k` the file declares or imports, as
  `@Environment(\.k)` does: it was B0212 ("which struct is this key path into?"). The value is checked
  against the type the key holds, and a `\.k` that is no key is B0202 with the way out (Mention).
- The Kotlin build compiles one file of a set of platform alternatives (`X.android.bloom`, else `X.native.bloom`, else `X.bloom`) and leaves `X.web.bloom` and `X.ios.bloom` out, as the checker reads them; both were compiled and declared their names twice. A route file's Kotlin file name is plain (`app/p/[id].bloom` is `app_p__id_.kt`).
- `items.count`, `.isEmpty`, `.first` and `.last` of a TS value Bloom could not type (`Foreign`) are
  B0601 with the fix (annotate the value, or `items["count"]` for a TS field of that name). They
  compiled to the TS field of the same name, `undefined` for an array, so `items.count > 0` was
  always false and the list never drew (Mention's G6). `if let v = <TS ternary>` already tests the
  value for `null` (#1593); a regression test now holds Mention's G4 shape.
- A generic class built with its type arguments written, `LiveList<Message>(key: { $0.id })`, is the class's `init` (`LiveList$$init(…)`), as the inferred `LiveList(key: …)` is: the web emitted it as a struct's memberwise literal (`{ items: [], key: … }`, no `Observable`, no methods). Its closures are checked with the written arguments, and arguments that contradict them are a mismatch. Kotlin already built the class; both have regression tests.
- A glass `Button(...).shape(.circle)` with a `.frame(width:, height:)` bigger than its size's rung (a 56 or a 64 on `lg`, a `Menu` trigger too) is a circle on Kotlin: its radius is a capsule of the box it is given, not half of the rung's height (it drew a rounded square, up to 16 px off the circle at 64). On the DOM a glass button asking for `xl` keeps it (it was the input's size).
- An icon that names its size inside an icon-only button (`Button(Icon(.phone).size(.xl)).size(.xl)`) keeps it on Kotlin: the button's glyph size overrode it, so the glyph drew at the rung's (small next to the DOM, which already let an icon's own size win). The glyph of an icon-only button follows one table on both backends, 14, 16, 20, 20 and 24 at `xl` (the DOM drew 20 at every rung).
- The TypeScript backend's `if let _ = optional` tests whether the optional holds a value; it was always true.
- On Android `IllustrationView(art, size:)` keeps its square in a smaller room (SwiftUI's `.frame`), its top-leading corner where the
  room's is and the rest past its trailing and bottom edges for the parent to clip: it shrank to the room, which scaled the art down and
  moved it, so a story's drawing (a square as tall as the 9:16 frame) was drawn at 0.56 of where the finger went.
- On Android an `Image` (and the pill composer's tiles) loads a `file:` or `content:` URL, and turns a photo upright by its EXIF orientation; a `file:` URL left the placeholder.
- iOS: the runtime compiles again (`FAB` handed `Button.tint` a tone where it now takes a `ButtonTint`), the bottom tab
  bar's band reaches the screen's edge and the bar rests on the home indicator's inset (the band stopped above it and
  left the strip under it unpainted), and a `Label`'s glyph and text are centred on each other.
- On iOS a `solid`, `subtle` or `outline` Button is the solid material, as on Android and the web (ADR 0015): `solid` the tone's colour
  (a neutral one the card), `subtle` the tone's subtle colour (a neutral one the muted fill), `outline` no fill and the theme's border.
  Only `glass` and `glassProminent` are glass; they were all tinted glass.
- `bloom ir --out` writes the generated `Routes` module (`Routes.blir`): a module of types only lowered to no function, so it was left out while the app's modules name `Routes.Route` (a fresh `bloom new` app). Such a module now declares its types with their layouts.
- A `JSONValue`'s lenient reads (`.string`, `.number`, `.int`, `.bool`, `.array`, `.object`) in a file checked outside a package (`bloom migrate`'s drafts) are the TS value's fields again, not B0205 "`JSONValue` has no member": the standard library's extension is not in scope there. Any other member is still B0205.
- Android glass in screen headers and footers samples the actual content beneath each control. The title, Back button and composer share the same Lens renderer and preserve input focus.
- On Android a `NavigationStack`'s leading page (`leading:`, a camera before Home) settled open is the page in front: the videos it
  draws, and those of a sheet over it (a story's ground, a GIF in a sticker tray), play instead of being paused as a covered page's
  are, and the tab under it is no longer in front (its feed's videos pause while the leading page is open).
- `bloomc build --lib` leaves the tests out of the library: a `bloom.json` package's `*.test.bloom` files and a test target's files were compiled into the output.
- `bloomc build --lib` builds a whole package that holds an Android or iOS `extern native` module (`modules/<Name>/`, oxy's OxyCore with `OxyPlatform`): the module's bridge is a stub in the TypeScript library (`isAvailable()` false, every call throws or rejects naming the module), where the build stopped at `cannot find the module ./Native<Name>Bridge`. A native bridge's import no longer warns B0602: the `extern native` block types its names.
- `--lib --platform` takes one file of a module's alternatives: the platform's (`AccountBackend.native.bloom` on Android) replaces the default `AccountBackend.bloom`, also where the compiler names the default file. Both were built, and the default's web-only imports stopped the Android build.
- An enum's case declaration (`case confirm(String)`) is no use of a name: a module whose only `confirm` was its case imported the standard library's `confirm` (the web's dialogs, which bring `@oxy.so/bloom`) into a library.
- `Locale.prefer` redraws every localized string and formatted date in place, in one flush and with nothing mounted again: on the web the
  standard library's `localize`, `preferredLocale` and formats read one locale signal the DOM runtime owns (`locale.ts`, through
  `locale-signal.web.ts`), so a helper's `String(localized:)` redraws too; a value a view places that a Bloom function, method or computed
  property makes as a `String` (a helper that localizes, `date.formatted()`) is a getter. A locale whose catalog is not loaded changes once
  it arrives, never through the fallback's words. The page's `<html lang>` and `dir` follow it (right to left for Arabic, Hebrew, Persian…).
  On Android the formats and plural rules of `""` read the app's language (state, so they recompose), and the layout direction and the
  configuration's locale follow it without rebuilding the screens.
- A format given no locale (`date.formatted()`, `n.formatted()`, a relative date, a comparison of strings) is written in the app's language
  (`Locale.prefer`), not the device's.
- A function that draws a view keeps what it built when a value it is given changes, on the web: a module function that returns a view (a live view function: `NavigationStack`, `IllustrationView`, an app's `func chip(_ label: String) -> View`) takes its data as getters or values (`Value<T>`), read where its body uses them (`$v(tabs)`), and a view hands it each reactive argument as a getter (`$r(() => …)`) inside the call's region, so the region is built again only for what the body reads as it builds (an `if`, a `let`), never for what a node, a modifier or a closure reads. `NavigationStack` hands its stack functions that read its tabs, sheets and action, and the stack reads each tab's title, badge, picture and route where the bar draws them (a change of their shape draws the bar alone again): Gemies' Activity dot and a change of language no longer build the stack again, with its screens, a composer's text, the scroll places and the kept tabs. A closure, a view, a binding and a namespace stay as they are; an extern module's binding takes plain values.
- `bloomc migrate` marks a `queryClient` call it has no form for (`setQueryData`, `invalidateQueries({
  predicate })`…) in a file whose `useQuery` it makes Bloom's `@Query` with a `// bloom: review` note
  (the file is "needs review", never a clean migration): the call still acts on TanStack's cache, where
  nothing reads any more, so a list would not refresh (Mention's G12). Its draft's `.count` of a TS value
  it could not type (B0601) is respelled `.length` as before, and a narrowed JSON member is typed through
  `JSONValue` first.
- Android: a field in a screen's `.bottomToolbar` (`TextField`, `Search`, `ChatComposer`) takes focus again. The
  toolbar was removed while the keyboard was up, which took the field's focus with it; it now rides above the
  keyboard while focus is inside it.
- The Kotlin glyph set has `film` (`Icon(.film)`, Remix's film strip), which Mention's profile draws in an
  empty video cell and which was `Unresolved reference 'film'` in the generated Kotlin. Every other glyph
  Mention's `.bloom` sources name (78 of them, found by reading each `.name` against Remix's set) was
  already there.
- `icons.py` generates Android's `Icons.kt` and iOS's `Glyphs.generated.swift` from Bloom's glyph set
  (`runtime/web/src/glyphs.generated.ts`) instead of the deleted kit's icon components, so a new icon can be added again
  (the steps are in the native runtime API doc); the outputs are unchanged but for their header, and a test fails when
  either is stale.
- Android: `.headingLevel(n)` on a view is `semantics { heading() }` (`.bloomRole(AccessibilityRole.header)`; Compose has no level),
  where the Kotlin backend passed a `headingLevel` argument `Text` does not take.
- A Button whose only content is an icon (`Button(Icon(.more))`) is Bloom's square icon button on
  Kotlin, as React Native draws it (`isSquare`): as wide as it is high, with no side padding (a
  circle at the pill's radius) and the icon button's glyph (14, 16, 20 and 20 dp by size). It was
  drawn as a text button, so Mention's profile "…" was a 106x94 px oval with a 16 dp glyph on the
  Pixel 8a against React Native's 94x94 circle with a 20 dp glyph.
- Android: the glyphs Gemies' menu draws (`plug`, `store2`, `shield`, `fileText`, `customerService`, `loginBox`,
  `smartphone`, `gift`, `folder`, `folderOpen`, `settings4`, and Bloom's own `menu`) exist; `icons.py` reads a glyph that
  is several paths.
- On Kotlin `@Environment(\.openURL)` is a `(URL) -> Void` where one is taken: `BloomOpenURL` implements the
  function type, so `Row(open: openURL)` needs no closure written around it, and `openURL(url) { accepted in … }`
  keeps its completion. A string key built at run time (`String(localized: item.label)`) resolves through the
  catalogs as a literal one does (a device test, `RuntimeKeyTest`, holds it).
- Android: a screen pushed over a `NavigationStack` runs edge to edge like a tab's page: its content passes under the
  system navigation bar and a scroll keeps its last row clear of it, instead of being cut at the bar's edge.
- Android's `AiChatShell` reveal drawer looks like the web's: the menu on the page's background, the card dimmed a
  tenth and 30 dp round, and a drag opens it from just past the system's Back strip. `navOpen` is accepted as an
  option of the shell as well as a modifier.
- Android: `.role(pressable ? .button : .none)` on a stack is the view's role, chosen by the condition, not an argument of
  the stack's constructor.
- On Kotlin, a screen's `.footer` is placed as Bloom's Screen places it (`inset`): the content's room ends 16 above it, so a list is cut there instead of running under it, and the footer clears the navigation bar.
- On Kotlin, a screen's footer steps aside while the software keyboard is up, as Bloom's Screen hides it, and the room it kept is the content's again.
- Android sheets follow the system back gesture and return to their starting position if it is cancelled. A downward drag at the start of a list or on the handle can close the sheet. Attached and detached sheets now observe a maximum width of 800 dp and cap their height on wide screens.
- Detached native sheets use the same regular glass as other Bloom controls. Buttons move and disappear with their sheet, nested sheets cover the presenting viewport and reopening during dismissal restores the controls.
- Android: a text `Skeleton` takes `.font(…)` and `.leading(…)`: its line is the font's, or the height it is given.
- Text on Kotlin is set at React Native's size, a whole number of pixels with the font's size
  rounded up, as `TextAttributeProps.setFontSize` does after the system font scale. Compose drew
  the exact size, a fraction of a pixel smaller. At font scale 1.15 on the Pixel 8a, a title-2 was
  60.375 px against React Native's 61, and the sign-in banner's title measured 667 px against 676.
  A letter spacing in em keeps its pixels, as React Native works it out from the size before
  rounding. A set line height is React Native's line box: the line height put through the font
  scale on its own (`PixelUtil.toPixelFromSP`, Android 14's curve included) and rounded up
  (`CustomLineHeightSpan`), where Compose kept an sp line height in proportion to the scaled font,
  so the Profile stat labels' 18 sp line was too tall. A line box under the face's own height is
  that box on the first and last lines too, as `CustomLineHeightSpan` cuts them: Compose padded a
  shrunk first line's top and last line's bottom back to the face's, so the stat labels' 52 px box
  at a 44 px Inter measured 54. The text editor's text is set the same way.
- The Kotlin runtime's own labels (a `Button`'s, a tab's, a list row's, `GroupedSection`'s,
  `FollowButton`'s, the text editor's) are set in Bloom's sans, Inter, as on React Native; they
  were drawn in the platform's Roboto, narrower ("Create account" 324 px against 347 on the 8a).
- Android: `ToolbarGroup(a, b)` of views a program holds as properties draws them instead of an empty group.
- An explicit `none` given to a parameter with a default other than `none` is `none` on the web, as in Swift and on Android, never the default (#1730): the call writes `null` (an optional argument `x ?? null`), the function takes `null | undefined` for it and reads `null` as `none` at its start (`const key = key$ ?? undefined;`), so JS's default parameter still takes the default for an argument left out. Types stay what `bloom check --tsc` reads: the parameter is `T | undefined | null`, the body's name `T | undefined`.
- A generic function's parameter of its type parameter given an explicit `none` is written with its type (`undefined as Item | undefined`), so TS infers the type parameter from it (`LiveChange<Item>`, not `LiveChange<undefined>`).
- A mutating member with a result on a field (`waiting.removeValue(forKey: id)`) changes one copy once: the result is read from it and the copy is the field's new value, its arguments read outside any closure (a narrowed `frame.packet.id` stays narrowed). `$mutated` types a map's or a set's copy as a `Map` or a `Set`.
- A modifier on a view the chain reads (`if let row = row { row.padding(…) }`, `source.sheet(…)` of a live view function) takes its nodes as a region (`$nodes($r(…))`), a `Node`, never a bare getter.
- The JavaScript backend preserves arithmetic grouping inside widening numeric conversions such as `gap * Double(count - 1)`.
- A `Routable` case whose last value is Optional and which an `@route` pattern does not name
  (`@route("/people/:username")` over `person(username: String, tab: String?)`) is in the Kotlin
  route table, its `tab` `none`: it was skipped, and no link opened it (Mention). A last value the
  pattern does name keeps both addresses.
- `bloom run web`'s server answers every address with no file behind it with the app's page, including one that ends like a file name (`/@john.doe`, a handle with a dot): it was a 404. Only a request that is not a page load for a missing asset of a kind the build writes is still one.
- The DOM's bare bottom bar plate and the ambient background follow the scheme in scope (`.colorScope`, the page), not the system's: the plate is a
  `light-dark()` of the bar's own `color-scheme`, and the ambient's blend is an inherited property each scheme scope sets, so a dark-scoped screen in a
  light app (or the reverse) draws its own. `theme-cascade-guard.test.ts` fails a node rule keyed on `prefers-color-scheme`.
- A screen's colour cascades from where it is set. On the DOM, a view that is its own screen (`.title(…).colorPreset(…)`, a profile's
  connections or about page) claims the page and the shell, so the background, the sidebar and the bars are no longer the app's colour
  under a screen drawn in the profile's; a screen whose colour is none (`.colorPreset(none)`, a profile with no colour) claims nothing
  instead of the default preset, so the app's colour reaches it. On Android, a screen's `ColorScope` is a claim the app's root scope
  takes while the screen is in front, outside a Deck panel and a sheet (`claim = true`), so the bars around it take its colour too.
  `theme-cascade-guard.test.ts` holds the runtime to it: only the theme engine declares the theme's colour variables.
- A screen whose root `VStack` holds a `ScrollView` or a list of its own (`VStack { Header(); ScrollView { … }.grow() }.bottomToolbar(…)`) is no longer wrapped in a second vertical scroll on Kotlin, which gave the list no height and drew nothing. `.screenScroll(.auto)` still asks for the wrapper by name.
- On the DOM, Back and Forward (the app's own and the browser's buttons) and a reload put every scroller back where the person left it. The document in a single column was left to the browser, which restores for the entry it reaches while the screen that is leaving is still drawn, once and before a feed has arrived, so it never came back; the page's stack now takes it over (`history.scrollRestoration = 'manual'`) and keeps it with the places of its boxes, by entry, in memory and in `history.state`. A `VirtualList` is remembered by the row at its top and its offset from the edge, not by pixels, because its rows far from the top are only estimated until seen and a screen drawn again has all of them estimated: the same pixels landed on another row. A place the content cannot hold yet is written again when the screen's tree or the content's size changes (never polled) until it holds, the person takes the scroll or 8 s pass, and a list stays on its row until its layout has been still for 250 ms. Restorations are instant whatever the page's `scroll-behavior`, a screen with no place starts at the top, a carousel inside a row or a row of chips is no place of the screen, and the places of an entry the history dropped are dropped with it (a panel's, at most 32 panels in memory). A Deck wider than the window comes back to how far it was scrolled across after a reload.
- A story's drawing lies where it was drawn: it fills the card as the viewer measures it (`StoryOverlayContent.frameHeight`, not
  the width's 9:16), and its strokes are drawn into a square with the frame in its top-leading corner, not centred in one (on the
  Pixel every stroke sat 39 % of the width to the right and too high).
- A Frames print in a story is its own size again, a square picture over its caption and time: its undeveloped film was as tall
  as its stack, which made the print as tall as the story on the web.
- `ColorPresets.bloom`'s lists (`colorPresets()`, `handleColorPresets()`, `premiumColorPresets()`, `namedColorPreset(_:)`) are the runtime's own: the standard library's `colors.ts` re-exports them from `@oxy.so/bloom-language/dom` (the paint engine's registry, `theme.ts`), which every DOM build, `bloom dev web` and `bloom test` resolve to the copy embedded in the compiler. It imported `@oxy.so/bloom/color-presets`, a module of the React kit that is gone, so an app's `bloom test` failed wherever nothing stale was installed (Mention's beta deploy). The build's and the dev server's `./colors` redirects go.
- The standard library's React forks of `system-dialogs.ts` (`@oxy.so/bloom/surfaces`) and `illustration-canvas.ts` (`@oxy.so/bloom/theme`, react-native-svg) go with the kit: the DOM's are the files themselves, and a `.web.ts` an older compiler wrote is removed. A test fails if anything the compiler embeds (the standard library, the DOM runtime, the text helpers) names `@oxy.so/bloom` or one of its entries.
- `bloom check` reads the runtime's own specifiers (`@oxy.so/bloom-language/dom`, `/core`'s `defineTokens`, `/text`…) from the compiler's embedded copy (`.bloom/dom/` beside the standard library), as the build bundles them: with nothing installed every `defineTokens(…)` warned B0602 ("cannot find TS declarations"). `defineTokens` returns the table untyped, read as the foreign value it was written as in its file and in any file that imports it.
- The web has a data layer again: `@Model` stores, sources, `Mutation`, `Realtime`, `QueryCache` and the DOM's keyed query
  observations (`observeKeyedQuery`, `observePagedQuery`) run on the standard library's own TypeScript (`stdlib/Bloom/data`,
  the React-free part of the deleted `@oxy.so/bloom-data`), which `models.ts` imported and no install provided. The React
  hooks a web view cannot run (`@Query` of a model, record or source) throw a clear error instead of failing to load. The
  data conformance runner (`test/data-conformance.test.ts`, against the Kotlin runtime's scenarios) and the persisted index
  test run again.
- `StoriesTray`'s skeleton is as tall as the tray: each tile's name bar is a line of the name's font (`Skeleton("text").font(.xs)`, 16) rather than a fixed 10, so the posts under it no longer move 6 when the people arrive.
- BloomSocial's stories viewer shows the people as they were when it opened: `StoriesTray` and `StoryRingButton` hand it a copy
  taken at the press, so an app's seen marks and hearts while it is open no longer draw the story in front again (its bar started
  over at each mark and a held story was let go); the heart answers at once from the viewer itself (`storyLiked`). The reply field
  takes what the reaction, heart and send buttons leave (it pushed them out of the row on a phone and in the wide card). The docs
  say how to keep the tray in place: a branch on a value read anew each time draws a new tray and closes its viewer.
- BloomSocial's `StoryDrawingView` draws every stroke over the strokes drawn before it, whatever its brush: the strokes are cut into
  runs in their order (`storyStrokeRuns`: pens and markers, highlighters, neon), each run over the ones before it. Highlighters and
  neon were drawn in layers of their own under every pen and marker, so a stroke drawn after a brush or colour change could lie
  behind earlier ones.
- Generated iPhone app targets link the runtime products used by their theme and connectivity notice.
- Swift: a view-typed value handed to a slot of another view (`PortableMessageAction(…, emptyAction: emptyAction)`) is written as the content of the slot's `@ViewBuilder` closure (`{ emptyAction }`); the bare value matched no overload and the standalone iPhone check failed with `generic parameter 'EmptyAction' could not be inferred`.
- SwiftUI: `Avatar(url, { name: n, initials: i })` passes the fallback disc's name and initials to the runtime's
  `Avatar`, as the Kotlin backend does (it stopped the build at "a record literal not typed by a struct").
- SwiftUI: `.blur()` with no radius is the island it is on Android and the web (the view on Bloom's glass in a
  capsule); it did not compile, and Bloom's NativeBench now builds for iOS.
- On iPhone, holding a view with both tap and long-press actions triggers the long-press action once. A quick tap still activates its primary action.
- SwiftUI output permits file-local functions to construct a private record or view in the same source file. Explicitly private user-written members keep their declared visibility.
- SwiftUI: `ForEach(xs) { x in … }` over values that are not `Identifiable` (an enum's cases) compiles, keyed by the
  row's `.id(…)` or by position as a builder's `for` is, and `Label(text, icon:)` is drawn (the glyph and the text,
  `xs` apart). Bloom's Demo builds for iOS.
- Apple grouped sections now honor the shared line, space and hidden separator styles, including the logical leading inset in right-to-left layouts.
- A SwiftUI host can pass an absent child to a compiled optional view slot. Conditional sections now remain absent when their hosted content is nil.
- SwiftUI groups the contents of buttons and links before applying their accessible names. Composite controls now present a single activation target to VoiceOver.
- SwiftUI transfers a matched control’s decoration and hit target when its sheet opens, restores the control on dismissal and respects Reduce Motion. The trigger stops drawing its animated decoration while fully covered. Sheets enter and leave without overshooting their bounds.
- SwiftUI apps load their bundled fonts from the correct resource paths. Text, group labels, navigation actions and avatars use the embedded Inter face and its variable weights. Regular display text uses Blomus Modernus.
- SwiftUI: a file route's optional parameter (`case agents(id: String?)`) is read and written (a segment only when it
  holds a value), a route's readers compile (`params[…].map({ … })` in a `guard`), and `.role(…)` takes `.alert`,
  `.tab`, `.tablist`, `.radio`, `.option`, `.checkbox`, `.switch`, `.progressbar` and a role chosen as the view draws
  (`.role(openable ? .button : .none)`, the runtime's `bloomRole`).
- SwiftUI renders settings sections, leading icons, values and multiline control rows. Chat text keeps its literal contents, point size and line height. Typed empty collections and view-valued records compile to native Swift values.
- Native forms honor a field’s keyboard options and keep a button’s size and theme during loading. Calls to views with custom input slots keep their events bound to the right argument.
- SwiftUI: a select's choices written as records (`SettingsSelect(title, binding, [{ value, label }, …])`, BloomUI's
  preferences) are the runtime's `SettingsChoice`.
- SwiftUI text preserves its line limit and per-run styling when transforming letter case. Named and explicit letter spacing resolve against the run's font size for em units and use points for pixel units.
- Full-width media with an aspect ratio keeps its requested width in a leading-aligned column, including when it has an outer margin.
- `Tab(...).badge(...)` on a `NavigationStack` whose routes are an enum with associated values no longer fails to compile on Kotlin ("type mismatch": a badge tab is a `Tab<Route.Notifications>`, which did not fit `List<Tab<Route>>`): the runtime's `Tab` is covariant in its route (`Tab<out T>`).
- `bloom test` never loads an installed React or React Native: Bun's preload (`bunfig.toml`, written beside the test's build) stands the page's stand-in module in for React, React DOM, React Native, their entries a package imports by path and the language's React root, whoever imports them. The build's own aliases reached only its own files, so a package from `node_modules` that named React Native (`@oxy.so/bloom/theme`) loaded the installed one and Mention's tests failed before the first. A test of the CLI builds such a package and fails if the installed one loads. The stand-in also names `jsx`, `jsxs`, `jsxDEV` and `Fragment`.
- The standard library's React-era files are gone: `router.ts` and `routing-expo.ts` (the React Native and Expo navigators, which no build installs since the DOM and the Kotlin runtime draw navigation) and the Expo fork of `native-storage.ts` (the one left requires no native module). `locale-hook.ts` reads the preferred locale with no React (the DOM draws the read as an observation). A test keeps the standard library's web path free of React, React Native and Expo imports.
- `bloom test` and the DOM build find a module file that exists only as platform alternatives (`X.web.bloom`, `X.native.bloom`), which the compiler imports by its base name (`./X`): it failed with `Cannot find module './X'`.
- `.navigationBarBackButtonHidden(true)` on the root of a pushed screen reaches the top toolbars inside it (`ScreenChrome(backHidden)`), so a screen that draws its own back arrow shows one, not two.
- `WebContent` on the web is as tall as its `.frame(height:)`: its box took its content's height inside the view's frame, so
  the page's `<iframe>` stayed at the browser's default 150 px whatever height the app gave it.
- A production web build preloads the display face again: the head read the display family from the font rules alone, where `--bloom-font-display` is not, so only Inter was preloaded. It now preloads Inter and the display face's cuts the first screen draws (a top toolbar's title, the regular cut; its large title, the bold one), judged from the entry and the chunks preloaded with it, each file once; `bloom dev web` preloads every cut.
- A module file written only for the native platforms (`X.native.bloom`, no `X.bloom` or `X.web.bloom`) is left out of the web's
  graph: `bloom test`, `bloom dev web` and the web build read a `X.bloom` that was not there and stopped with "No such file or
  directory" (oxy's `OxyNativeHost.native.bloom` stopped every Mention and Gemies push).
- A `VirtualList` row keeps its `@State` when it is drawn again: the DOM writes each `@State` as `$state("name:Type", value)` (`row-state.ts`), and a row's build finds its cells again in a store the list keeps for the row's key, by name and order, so a "Show more" opened, a warning revealed or a poll read is as it was left once the row comes back near the screen. A row whose key leaves the list takes its cells with it; a state made after the row's build (a sheet it opens) is a plain signal. Outside a list nothing changes.
- On the DOM, `.when(.dark)` holds where the scheme in scope is dark, as `color-scheme` cascades: a view with a scheme of its own (`.colorScope`) is an
  `@scope` that stops at the next one, so a light-scoped view in a dark app (or a dark one in a light app) draws its own; the page's forced mode, else
  the system's, holds only where no view says otherwise. Android already read the scope's `LocalDark`.
- A class's field written through another class's field (`self.inner.count = 3`, `self.holder.inner.count = 6`, `local.inner.count = 7` with `inner` a class) is written in that object, through its store when it is observable, on the web and Android: it was a copy of the object put back in the field (`self.$set("inner", { ...self.inner, count: 3 })`, Kotlin's `this.inner.copy(…)`), which replaced the class with a plain value and lost the write. A `let` holding a class is written through, as Swift's is (it was B0403). The standard library's Engine.IO session writes `self.memory.webSocketFailed` directly again.
- `body` names a closure's parameter (`{ body in … }`, `{ (body: String) in … }`), as the other keywords that never start an expression do.
- A `private` type's members are its file's: lowered to `T$m` they are no longer offered to the module's other files, where a call of another type's member of the same name (`self.send(…)` of `HTTPClient`) imported the private one and failed (B0603). The Engine.IO session's `write` is `send` again.
- A free function that reads an `@Observable` model through its type (`func hasUnread() -> Bool { Store.shared.unread > 0 }`), or calls one that does, of the file, the module or another module, is read in a reactive region where a view's body calls it (a node's or a modifier's argument, a branch, a body `let`), so it draws again when what it read changes; Kotlin already recomposed it.
- Kotlin: `xs ?? []` and `table ?? [:]` take the empty value's type from the left side (or the whole) when the checker left the literal's unsolved, never `listOf<Any?>()`.
- An optional field of an `@Observable` store compared with `none` (`Menu.shared.reporting != none`) in a view's body, a modifier and a function holds a regression test on both backends.

## 1.23.0

### Compatibility

- `QueryCache.shared.update(where:)` runs on `@oxy.so/bloom-data` 0.6.0's
  `QueryCache.updateWhere`: an app that calls it needs `@oxy.so/bloom-data` 0.6.0 or later.
  Nothing else needs a newer `@oxy.so/bloom-data`.

### Added

- Kotlin: an app's `length` and `corner` tokens (`defineTokens`). A length of points or a corner
  is a `Dp`, a percentage a `LengthFraction` that a frame's width or height fills
  (`fillMaxWidth(0.48f)`). A token named by no identifier (`"48%"`, `"13"`) gets a name the JVM
  takes (`_48pct`, `_13`), and `t.length["48%"]` reads it.
- `bloom migrate [--write] [--report] [--print] [--jobs N] <paths…>`: moves embedded-language
  `.tsx` modules to Bloom 2.0 `.bloom` files (ADR 0002, phase D). It covers views, screens and
  routes, a file's TS imports kept in migration mode, className through the codemod's table, and
  `toElement`/`Embed` from the language's core entry. This is the `bloom_migrate` crate.
- `--write` writes every module that migrated or needs review (`// bloom: review` markers) as
  `X.bloom` and `X.d.bloom.ts`, then removes `X.tsx`. Every file is written and read back before
  any TS is removed. A file that cannot be read or written is refused on its own, and the rest of
  the batch goes on. After writing, a module that does not check against the batch's `.bloom`
  modules is migrated once more. If a route still does not check, it goes back to its TS, refused.
  Any other module stays written, with a warning.
- Only `.tsx`/`.ts` modules are migrated. A `.bloom`, `.d.ts` or `.d.bloom.*` file named on the
  command line is skipped. `--write`, `--report` and `--print` are rejected on other commands, and
  `--check` is rejected without `--from 0.x`. `--report` lists what stays TS and why.
- A `Codable` struct's `@jsNull` field (`@jsNull let deletedAt: Date?`, TS's `Date | null`) is
  `null` on the wire: its derived encoder writes `none` as `null` rather than leaving the key out
  (the standard library's new `Optional.encodeNull`), and `null` or an absent key decodes as `none`.
  The encoder reads the field's TS `null` as `none` first, so the emitted TS type-checks.
- Kotlin: another module's static function passed as a value (the standard library's
  `Double.decode` a derived `Codable` hands to `Optional.decode`) is a function reference
  (`::Double__decode`), which kotlinc requires.
- `Color(hex: "#8b5cf6")` and SwiftUI's `Color(red:green:blue:opacity:)`: an app's own colour
  wherever a colour goes, on the TypeScript backend, the DOM renderer and Kotlin (Compose's
  `Color`). Written out it is a constant, and a hex that is none or a channel outside 0 to 1 is
  B0502. A `Color` property is `InkToken` in TypeScript and Compose's `Color` in Kotlin.
- `Deferred(after: preloadTagField()) { FeedBuilder(…) } placeholder: { Shell() }`: the placeholder
  stays until the lazy views in the content have loaded and the pending value (a TS promise or a
  Bloom `async` call) has settled, a rejection included; it is started once per mount. On TS it is
  the runtime's `DeferredAfter`; on Kotlin a Bloom `async` call runs in a `LaunchedEffect` and the
  placeholder is drawn until it is done (a TS promise there is reported). `after:` of anything
  else is B0614. Without `after:` the output is unchanged.
- `@discriminator("type")` on an enum whose cases each hold one struct: a flat tagged union, as
  TS and JSON write one. TS's type is `({ type: "image" } & ImageMedia) | …`, a case is built
  `{ ...media, type: "image" }` and matched by its tag with the value bound as the struct. A
  `Codable` one decodes the struct of the tag's case from the same object and encodes the struct's
  fields with the tag (the standard library's new `jsonTagged`). A case that holds no single struct
  is B0106, a struct field named as the tag B0217. Natively the enum is unchanged (a sealed class);
  only its codec is flat.
- `import lazy { ComposeScreen } from "./ComposeScreen"`, `Deferred { ComposeScreen(…) }
  placeholder: { … }` and `preload(ComposeScreen)`: a view whose module loads when it is first
  drawn or preloaded. On TS each name is one `lazyView(() => import("./X").then((m) => m.X))` (a
  plain `import()`, no static import), `Deferred` is React's `Suspense`; on Kotlin the view is a
  static call, `Deferred` draws its content and `preload` does nothing. A lazy view drawn outside
  a `Deferred` or used as a value is B0612, a lazy import of a non-view B0611, `preload` of
  anything else B0613; the DOM renderer reports it (B0960). The formatter and the tree-sitter
  grammar read `import lazy`.
- A `Codable` type's `JSONValue` field (`[String: JSONValue]`, `[JSONValue]`, `JSONValue?`) is
  free-form JSON, coded as it is: the standard library's `JSONValue.self` decodes and encodes any
  value unchanged (TS's `unknown`, Kotlin's `Any?`). On Kotlin, a derived coder passes a standard
  library decoder as a function reference (`::JSONValue__decode`) even when the standard library is
  not emitted beside the module.
- `navigate("/search", q: text, replace: true)`: `replace` is a Bool option, never a route parameter
  (no B0702). It is emitted as the runtime's third argument.
- The standard library's `canDismiss() -> Bool`: whether `dismiss()` has somewhere to go back to.
  On an expo-router app that registers no `NavigationStack`, `dismiss()` and `canDismiss()` are
  expo-router's `router.back()` and `router.canGoBack()`; before, they threw "no NavigationStack
  is mounted".
- `push(href: "/post/42")` and `replace(href:)`: an app of expo-router's file routes moves to a
  path. TS calls the language router's `push` and `replace`, imported under names of the
  compiler's so a file's own `push` import stays its own; Kotlin moves the runtime navigator
  (`Environment.navigator`, read where the view draws), opening an `http(s)` URL with
  `Environment.openUri`. The standard library's `push(route)` of a `Routable` enum is unchanged:
  the label tells them apart, and a function of the file's own taking an `href:` wins. The DOM
  renderer reports it.
- `QueryCache.shared.update(where:) { (value: T) in … }` (Data.bloom): changes every cached key the
  predicate takes that holds a value, such as each copy of a profile under its several keys. `none`
  from the change leaves that key alone, a paged key is skipped, and the predicate must pick keys
  of one type. In a `Mutation`'s `optimistic:`, a throw restores every key it changed. It works on
  TypeScript and on Kotlin, and a shared data-conformance scenario (`update-where`) holds both to
  the same output.
- `Redirect(to: href)`: a view that draws nothing and, when it appears, replaces the route on
  screen with the path (expo-router's `<Redirect href>`). TS draws the language router's
  `Redirect` (a deck panel's own on the web), imported under a name of the compiler's so a file's
  own `Redirect` import stays its own (and is what `Redirect` names there); Kotlin replaces the
  route from a `LaunchedEffect(Unit)` through the runtime's `Environment.navigator`, which the
  Kotlin runtime has yet to provide. A call without one `to:` is B0207; the DOM renderer reports it.
- SwiftUI's `.rotationEffect(.degrees(a))`, `.radians(r)`, `.zero` and `anchor:`: the language's
  `.rotation` in degrees (a token when written out as one: `.degrees(45)` is `"45"`) and the
  chain's `.anchor`. Kotlin draws `.rotation` and `.rotationEffect` now (`bloomRotation`, a turn
  of the draw layer about the anchor), where it drew neither; so does the DOM renderer (CSS's
  `rotate` and `transform-origin`).
- `.onScreenFocus { }` and `.onScreenBlur { }` at the end of a view's body: the screen's focus
  effect and its cleanup, run each time the screen comes into focus and each time it loses it
  (the latest body, never a stale one). TS calls the language router's `useScreenFocus`; Kotlin
  the runtime's `ScreenFocusEffect`, which the Kotlin runtime has yet to provide. The formatter
  keeps them as written; the DOM renderer reports them.
- `Slot()`: where a layout draws the route below it, with no navigator of its own (expo-router's
  `<Slot />`), anywhere in a layout's body (`VStack { Header(); Slot() }`). TS draws the language
  router's `Slot` (a deck panel's own on the web), imported under a name of the compiler's so a
  file's own `Slot` import stays its own; Kotlin calls the runtime's `Slot()` composable, which the
  Kotlin runtime has yet to provide. A call with arguments is B0207; the DOM renderer reports it.
- `Bloom.Illustration`: SVG art as a typed tree in the standard library (groups with a transform
  matrix and a clip, paths filled and stroked with a solid colour or a user-space linear gradient,
  colours blended `strength` percent towards a theme role: `surface` is `primaryLight`, `vivid`
  is `vivid` (else `tint`), `secondary` is `secondary`), drawn by `IllustrationView(art, size:)`
  with react-native-svg on TS, painted once per theme. The DOM renderer reports it (B0960).
- `bloom gen illustrations <dir>… --out <dir> [--check]`: one `.bloom` view per SVG (an `.svg`, or
  an app's `.svg.json`), `<Name>Illustration(size:)`, each its own module so a web build loads only
  the art it draws. Art outside the subset fails, naming the file, the element and the attribute.
- Per-module manifests: with `.modules(in: "Sources")` among a package's targets, every
  `Sources/<Name>/Module.bloom` (`let module = Module(dependencies: ["MentionCore"], native:
  .island)`, `.module`'s labels without the name) declares module `<Name>`, read into the same
  target list as `Package.bloom`'s own. Adding a module adds a file and never edits
  `Package.bloom`. `.app(…, dependencies: .everyModule)` depends on every module of the package.
  Imports are checked against each `Module.bloom`'s `dependencies:` (B0802), cycles across the
  files are B0805, a module declared both in `Package.bloom` and in a `Module.bloom` is B0813, and
  an unknown module's B0801 suggests creating its `Module.bloom`. `bloom check`/`build`, the IR,
  the native host and its islands, the Metro and Jest transformers (their cache keys hold every
  `Module.bloom`) and the language server (it watches `**/Module.bloom` and rebuilds the graph)
  read the merged graph. `Module.bloom`, like `Package.bloom`, is a manifest and never a module
  source. A manifest without `.modules(in:)` reads as before.
- `bloom patch` refuses a view body that draws more than the store build's Bloom VM can draw yet (P043): a node or modifier its view driver doesn't perform, a hook, an embedded view or an environment read. Such a body would trap on the device. The Kotlin VM draws `Text`, `Spacer`, `HStack`, `VStack`, `.padding` and `.spacing` so far.
- `bloom migrate --write` keeps a route's file under an app's `app/` (the nearest ancestor named
  `app` beside a `Package.bloom`) as the one line Expo Router finds,
  `export { default } from './<name>.bloom';`, instead of deleting it: Expo Router discovers
  `.[tj]sx?` files only, so a written route stayed on the web app. A platform's file keeps its
  suffix (`deck.web.tsx` re-exports `deck.web.bloom`); a test under `app/**/__tests__` is no route.
- Deep links on the Kotlin native host.
  - `App(links: ["mention.org", "www.mention.org"])` in Package.bloom lists the web hosts whose
    `https` addresses the app opens.
  - `bloom-native --android-project` writes an `ACTION_VIEW` filter for each of `schemes:`, and one
    verified filter (`autoVerify`, Android App Links) for those hosts.
  - Each `Routable` enum gets the way back from a path to a route (`/p/42` is `.p(id: "42")`).
  - `Navigation.open(uri)` opens that route: at a cold start as the stack starts, and over the
    screen in front while the app runs. The generated activity calls it.
- The Kotlin runtime holds a view's handle: `BloomRef<H>` is the `ViewRef` a parent remembers,
  whose `current` (not snapshot state, as React's `ref.current`) the child view sets while it is
  composed through `BindHandle(ref, handle)` and clears when it leaves. The compiler's Kotlin emit
  for `ViewRef`, `.ref(r)` and `@Forwarded` builds on it.
- `Button.linkTone(.primary | .secondary | .text)` on Kotlin: a plain button drawn as a link, as
  Bloom's `resolveLinkButtonPalette` paints it. Its label takes the primary colour, the secondary
  text or the text colour, with no fill, and a pressed text link turns to the secondary text.
  It needs `.style(.plain)`, and a `.tint(…)` beside it wins, as on React Native. Like on React
  Native, it is never underlined on a phone. The emitter used to write `Tokens.secondary`, which
  kotlinc rejected; it now writes `LinkTone`. The new golden is `button_link_tone`.
- The Kotlin backend draws `Card` as Bloom's card on Android: the surface layer's fill (the card
  colour on the page, the next surface up inside another surface) as the material, with its rim
  when it has no border; the style's defaults (`solid` raised at shadow-s, `outline` a 1 border,
  `subtle`, `plain` with no fill) and `.outline()` / `.elevation()` over them; `.radius()` (the
  card's 20 by default; `panel` and `concentric` are that on a phone); its padding inside its fill
  and border; `.clipped()` clipping the content to the corner; the content a column, or a row with
  `.axis(.horizontal)`, `.spacing()` apart. A tone other than `neutral`, the `floating` elevation, `.align`, `.justify` and
  `.cornerCurve` are reported as not drawn yet.
- Kotlin: `DialogHost`, the host's dialogs for the standard library's `confirm` and `alert`. An
  Android app that compiles `Dialogs` has it at its root: each awaited call shows Bloom's centred
  card (the title, the message, the buttons stacked full width, in the locale's words unless the
  caller names its own), the newest on top. Confirm answers true; cancel, the backdrop and back
  answer false; a cancelled caller's dialog closes.
- `Grid(cells…)` on Kotlin, drawn as Bloom's `ResponsiveGrid`. Its cells sit in equal columns:
  as many as fit at `.minCellWidth` (320) and `.spacing` (16) apart, up to `.columns` (2) and the
  cell count, and at least one. With `.flow(.rows)`, cells fill rows that are as tall as their
  tallest cell (`.stretchItems()` draws each cell at that height). With `.flow(.columns)`, there is
  one stack per column. The cells may be a list (`Grid(xs.map { x in … })`), which the backend
  draws as a loop over it. Mention's `ContentSkeleton` uses it. The column count is held on the JVM
  to ResponsiveGrid's rule (`scripts/grid-columns-conformance.sh`).
- Kotlin draws `IconCircle(.glyph)`, as Bloom's React `IconCircle`: the glyph in the primary ink on
  the primary-subtle disc, 64 across (52 at `.size(.lg)`), the glyph at its icon size. A frame from
  the caller sizes the disc. A caller's `.corner` does not yet replace the disc's round shape.
- Kotlin, for Mention's feed controls:
  - `.corner(.infinite)` draws a capsule (the corner scale's `full`, `Corner.infinite`).
  - A `Bool` variant (`.when(cond, { v in v.background(…).zIndex(…) })`) reads a token written as
    text (`"background/80"`, `"floating"`) as the modifier's token; a number written as text
    (`"384"`) is still reported.
  - `Button { Icon(.arrowUp); Text(…) }.onPress(f)` draws its trailing closure as its content, side
    by side 2 apart, as React Native's button lays its children. Before, the closure was passed as a
    second `onPress`.
  - `.flex("1")` (and `auto`, `grow`) is a weight in its stack; `initial` shrinks.
  - The `close` and `arrowUp` glyphs are drawn.
  - A background written after the view's corner is drawn in the corner's shape, as React Native
    rounds a view's background whatever the order.
- The Kotlin runtime has a navigator: `BloomNavigator` (the back stack as app paths, with `push`,
  `replace` and `back`), `LocalNavigator`, which the host provides at its root, and
  `BloomPathNavigator` / `rememberPathNavigator()` over a snapshot-state stack, or
  `BloomRouteNavigator` over an app's own stack (its emitted `Navigation`).
  `Environment.pathname` (expo-router's `usePathname()`) and `Environment.navigator` (what
  `Redirect(to:)` replaces through) read it. Outside a navigator the path is `/` and every move does
  nothing. Moves run on the main thread's next turn, so a redirect in a screen's first frame never
  edits the stack mid-composition; a link with a scheme is opened outside the app.
- The Kotlin backend gives `.onBack(action)` the platform's BACK (Android's button and gesture):
  while `action` is set, BACK runs it; `none` leaves BACK to an outer view's `.onBack`, then the
  navigation host's Back, then the activity, which leaves the app. The innermost `.onBack` wins.
  A host that keeps covered screens composed provides the runtime's `LocalBackInFront` as `false`
  for them, so a covered screen does not take BACK from the one in front. In an island, React
  Native's screen still handles BACK, as before. On the native host, the screen's root view's
  `.onBack` is also the header's back arrow; an inner view's (a confirmation box) is only BACK.
- The Kotlin runtime takes what Mention's native profile draws with:
  - `Image(source, alt, contentFit, onError)`. `alt` names the picture to accessibility, and an
    empty `alt` leaves it decorative. `onError` hears a load that failed, with its message; an
    HTTP failure reads "status code: 404", as Glide words it, so `classifyImageFailure` can read it.
  - `ProgressView(foreground:)`, which colours the arc.
  - `Pasteboard.general` on Android's `ClipboardManager`, through the externs of the standard
    library's `Pasteboard` module (`--std Pasteboard`), as Bloom's own `BloomPasteboard` module
    reads and writes it.
- The Kotlin runtime has `ScreenFocusEffect` (what `.onScreenFocus` and `.onScreenBlur` compile to,
  expo-router's `useFocusEffect`): its block runs each time the screen comes into focus (it is the
  screen in front, `LocalBackInFront`, and the app is resumed) and is cancelled when it loses focus,
  so an `.onScreenBlur` body runs then. Outside a navigation host a screen is focused while the app
  is resumed.
- On Kotlin, a screen's `.footer { … }` draws at the screen's foot, and the content keeps its height clear. `.replacesBottomBar()` hides the app's bottom bar while that screen is in front. Mention uses them for its signed-out "Don't miss what's happening" banner.
- On Kotlin, `.headerPlacement(.overlay)` starts a screen's content under the floating header. A `VirtualList`'s `.headerContent` rises under it, the way a profile's banner does.
- On Kotlin, `Button(…).inverted()` takes the theme's text colour as its fill and the background as its label, as Bloom's `inverted` does: the banner's "Create account".
- Bloom's share on Kotlin: `shareUrl(ShareUrlInput(url, title, message))` and the composable
  `useShare()` (Bloom's `shareUrl` and `useShare`) send a link through Android's chooser, as
  React Native's `Share.share` does: `ACTION_SEND` of plain text, the link after any message, the
  title as the subject. Where no chooser can start, the link goes to the clipboard (`Copied`); the
  outcome is Bloom's `ShareOutcome`. A native host passes it to a screen's `onShare`.
- The Kotlin runtime has `Slot()` (expo-router's `<Slot />`): a layout draws the route below it
  there, the child route in front, which the host provides in `LocalSlotContent` around each layout
  it draws. Outside a host (a preview, a test host) it draws nothing. A Kotlin build of a layout
  with `Slot()` no longer fails at kotlinc.
- Kotlin: a run of a Text takes `.font` (its size, and the token's weight when the run sets none)
  and `.background` (a highlight behind its glyphs), as PostItem's thread chip
  `Text(" 1/3 ").font("11").background(.surface)` does. A run's `.corner` and `.label` draw
  nothing on Android, where React Native's nested Text ignores a radius and has no label of its
  own; they are no longer reported as not covered.

### Changed

- `bloom migrate --from 0.x` writes a view's `effect` members as 2.0's modifiers on its body.
  An effect whose `id:` is any integer literal, or `()`, runs once and becomes `.onAppear { … }`,
  with each top-level `defer` as `.onDisappear { … }`. When a `defer` reads a local of the
  effect, the effect becomes one `.task { … }` that waits for its cancellation. `effect(id: x)`
  becomes `.task(id: x) { … }`, its `defer` running when the task is cancelled. A debounce
  (`setTimeout` cleared by its `defer`) becomes `sleep(for:)` before the work.
- An `effect` with no `id:` re-runs for what it reads, which no modifier can say, so it stays as
  it is. The one exception is the reset `if seen != v { seen = v; … }`, which becomes
  `.onChange(of: v)` when `seen` starts as `v` and nothing else writes it (`.onChange` does not
  run on mount, and in that case neither did the reset).
- Rebuilt bodies keep their comments. The notes give the line as written. Effects whose rewrites
  would overlap stay as they are, with a note.
- `bloom migrate --from 0.x` keeps a `@jsOptions` function's parameter labels, and writes a view's
  value refs (`@ref x = v`) as 2.0's `@State` of a `Ref(v)` read as `x.value`, interpolations
  included. A ref handed to a host view (`.ref(field)`, `.inputRef(field)`) becomes its
  `ViewRef<T>()`. A view where a binding shadows one of its value refs stays 0.x, with a note.
- A Bloom struct passed where a TS module's own struct type is taken (`scheduledDate(post)`, with
  a shared types package's `Post`) is no longer B0201 when it has each field TS requires but one
  of a type Bloom reads as another (a TS enum, a tuple): it is emitted `(post satisfies Post)` and
  TypeScript checks it (`bloom check --tsc` reports tsc's error at the `.bloom` span). The same
  holds for a TS value fit to a Bloom struct: its copy is emitted `satisfies` the struct. A
  required field that is missing stays B0201, which now names it (`it has no \`id\``).
- `bloomc migrate` takes up a module that imports a `.bloom` module (a route drawing its screen as
  JSX, `import { WelcomeScreen } from '@/components/WelcomeScreen.bloom'`), as it does one that
  imports `@oxy.so/bloom-language`. Such a route was skipped without a line in the report.
- The Kotlin runtime's window glass draws the page under it once a frame per band (a run of glass
  surfaces sharing rows, such as a tab bar and its button) and every glass in the band blurs that
  layer, where each glass drew the page again into its own layer. It warms the GPU's programs
  before a fling needs them: the page drawn into a layer as it fills, and the feed's draw families
  (images, rounded and circular clips, gradients, strokes, text, emoji) drawn once into a small
  layer as the page first shows, both invisible. On the Pixel 8a, Home's fling jank on a cold
  install is level with the island feed's (0.91% and 0.98% against 0.65% to 1.06%).
- A `Routable` case's path segment is now its name in kebab-case: `case trendGraph` is
  `/trend-graph`, where it used to be `/trendGraph`. One-word names are unchanged.
  - This applies to every router table: the Bloom router, the Expo file routes, the tab bar's
    hrefs, and the Kotlin host.
  - No shipped app has a multi-word `Routable` case (core27 checked every Oxy repo).
- An Optional last associated value may be left off a path. `case search(query: String?)` matches
  both `/search` and `/search/<query>`:
  - `href` leaves off a `none`;
  - a link without the segment reads `none`;
  - the Expo path writes both route files.

  Every other value stays required.

### Performance

- Kotlin: `Character`'s `isLetter`, `isNumber`, `isWhitespace`, `isUppercase`, `isLowercase` and
  `isPunctuation` read the code points' general categories instead of matching a regex on every
  call. They give the same answers: a new JVM check compares them with the regexes for every
  Unicode scalar. Code that tests text one character at a time, such as a feed row's linkify,
  no longer runs a regex match per character.
- Kotlin: a view's `static let` is built once, as its top-level constant (`Card__fallback`); the
  composable names it, where it used to rebuild the value on every recomposition (an
  `Illustration`'s whole drawing tree, each frame it recomposed). (Its code already shipped in 1.22.0, whose notes left it out.)

### Documented

- The spec's interop rule says a passed-through TS value's value semantics assume TS does not
  change the object in place after handing it over, and the emit golden pins that a list read
  from it and written in place is copied first.

### Fixed

- A labelled stack on Android exposes its accessible name alongside its tap action. Stacks and icons keep their test identifiers on the native element. The filled location pin can be used in a native location preview.
- `await field?.save() ?? false` compiles: as in Swift, the `await` covers the whole expression,
  so an optional chain's async call is awaited where it is and reads as `Bool?`. It was B0201
  ("expected `async Bool?`, found `Bool`") on the default, so a view handle's async method needed
  an `if let` around it.
- `bloom build android` bundles again when only an `EXPO_PUBLIC_*` variable (or `NODE_ENV`)
  changed: the bundle task takes the public environment as an input. Gradle does not track the
  environment, so a flag flipped alone left `createBundle…JsAndAssets` UP-TO-DATE and the APK
  shipped the JS built with the old value.
- `update({ goldReputationCheck })` where a TS function takes a value (an object type, read or
  not, or a generic's `T` such as a mutation's variables) is B0201, "`{ goldReputationCheck }` is
  a closure, not an object", whose help names the record literal Bloom takes there,
  `{ goldReputationCheck: goldReputationCheck }`. A generic `T` took the closure silently, and an
  object type Bloom reads reported only the function type's mismatch.
- `{ (ok: Bool, s: String) in … }`, Swift's typed parameter list, is a closure of two parameters.
  It was read as one tuple's names, so passing it to an optional function type
  (`Mutation(onSuccess:)`, `useCallback`) was B0201 "takes a tuple of 2". An untyped
  `{ (a, b) in … }` still names a tuple's items.
- The DOM renderer compiles the existing grouped row modifiers `.descriptionLines()`, `.leadingView()`, `.value()` and `.chevron()`.
- A view where TS takes a React element beside something else (`icon: ReactNode |
  IconComponent`, chart-cards' `ChartIcon`; `trailing?: ReactElement | string`) crosses as an
  element, `toElement(view)`, as where TS takes only an element. Before, it was handed over as
  the language's node, and TS or the screen failed. (Its code already shipped in 1.22.0, whose notes left it out.)
- A `func … -> ReactElement` (or `-> ReactNode`, imported from `"react"`) returns its view as an
  element; before, it returned the language's node. (Its code already shipped in 1.22.0, whose notes left it out.)
- `Embed(x)` where a TS component takes a `ReactNode` (Bloom's `GroupedSectionItem`'s
  `rightElement:`), alone or as `cond ? Embed(x) : none`, reaches React as one element: a TS
  component's own (`$jsx(Badge, …)`), a Bloom view's `toElement(x)`. It was
  `toElement(Embed(Embed(…)))`, whose inner `Embed` node React was handed as a child ("Objects are
  not valid as a React child"). `Embed(TSComponent(…))` in a Bloom tree is one `Embed` of the TS
  element too, never an `Embed` of an `Embed`.
- `@Environment(\.locale)` in a file that doesn't import `Localization`: `locale.identifier` is a
  `String`, so the Kotlin backend calls `isEmpty()` on it (it read `isEmpty` as a property, which
  doesn't compile).
- `if let v = value` of a TS value Bloom does not map (an entry of a
  `Readonly<Record<string, T | undefined>>`, a `?.` read of one) tests it for `null` on TS and the
  DOM, as it does an optional. It emitted `if (true)` (or `(($t = x?.y), true)` in a later clause)
  and then read the value unguarded, so a missing key threw at runtime.
- Kotlin: a closure passed past a skipped default (`PostItem(post: p, onLike: { … })`) takes the
  arity of the parameter its label fills. It took the type of the parameter at its position, so a
  `() -> Void` closure there came out as `{ _ -> … }` and kotlinc rejected the call. (Its code already shipped in 1.22.0, whose notes left it out.)
- Kotlin: `Kind(rawValue: $0)` inside a closure (`raw.flatMap { Kind(rawValue: $0) }`,
  `names.compactMap { … }`) finds the case again. The lookup's implicit `it` shadowed the closure's
  `$0`, so it compared each case with itself and returned no case, without an error. The lookup now
  names its parameter (`firstOrNull { entry1 -> entry1.rawValue == it }`).
- **On Kotlin, a text in a box shorter than its lines is drawn whole.** React Native lets the
  lines overflow their box, centred by the row's alignment. Kotlin instead cut off the last line's
  descenders, for example on PostItem's "Reposted by" line in its 18-high row at a font scale of
  1.15. The runtime's `Text` now keeps its own height and overflows evenly above and below the box,
  and the box's size is unchanged. `.clipped()` and `.corner(…)` still clip. (Its code already shipped in 1.22.0, whose notes left it out.)
- A list row's own tokens by their Swift names: `.density(.compact)` on `ListItem`, `MailRow` and
  every node with densities of its own (it was B0502), and `.supportingLines(.adaptive)` (it was
  B0212). `.supportingLines` still takes a count written out (`.supportingLines(2)`): the spec's
  new `numbers` lists the parameters that take a whole number besides their tokens. (Its code already shipped in 1.22.0, whose notes left it out.)
- On React, a view that holds a `navigate(…)` emits `const bloom$router = useNavigator();` once, and
  each `navigate` in it (its handlers' too) is passed that router. A view with a called
  `navigate(…)()` is a component, not drawn inline. A view whose `navigate`s are only press values
  stays inline, with no hook. The DOM and Kotlin are unchanged.
- A TS value fit to a Bloom struct carries a TS `null` in an optional field as `none`
  (`fan.name ?? undefined`), not as `null`, which a `String?` never is; a `@jsNull` field keeps it.
- A `for` among a `Text`'s or a `RawText`'s runs draws them: `RawText { for part in parts { if …
  { Text("Terms").link(url) } else { Text(part) } } }` was one run holding an array, which
  checked clean and drew nothing. The loop's runs are now the text's own, spread in order
  (`...parts.flatMap(…)` when an iteration draws several), wherever the loop stands. (Its code already shipped in 1.22.0, whose notes left it out.)
- A TS component's one-line builder holding a value whose TS type Bloom cannot read
  (`DropdownMenuRadioItem(value: lane.id) { lane.name }`, with `lane` from a hook whose return TS
  infers) is the component's children as given, as JSX's `{lane.name}` is. It was drawn as a node,
  and a string there drew nothing, with no error or warning.
- A TS type read in a file and through a `.bloom` module it imports is one type when one of
  its fields is an intersection (`threadItems: Array<DraftBox & { id: string; text: string }>`).
  The intersection and its inline member shared a name and a path, so an importer took the
  2-field member for the 16-field element, and `Draft` was "expected `Draft`, found `Draft`".
- Development builds keep fresh array literals and concatenations writable when a local variable or private field mutates them in place.
- `bloomc migrate`: an async closure handed to a `.bloom` module's function (`EmptyState({ error:
  { onRetry: async () => { await onRetry() } } })`) is Bloom's, its slot typed `async throws`, so its
  `await` is `try await`. It was written in the TS-callback form, `await x?`, which is B0214 there.
- `bloomc migrate`: a type parameter bounded by `string` (`<Code extends string>`, a picker over a
  string union) is no parameter in Bloom, `Code` read as `String`. It was printed as `struct X<Code>`,
  which failed on a `String` operation of it (`foldSearchText(option.code)`, `===`).
- On Kotlin, `.aspectRatio(r)` with a ratio of 0, a negative one or NaN sets no ratio, as React
  Native ignores it, where Compose threw during composition and took the screen down. An `Int`
  ratio read from data (an image whose size is unknown) can be 0.
- Kotlin: a comparison among a call's arguments or a list's items is parenthesised:
  `Row(isParent: i < last, isChild: i > 0)` emitted `Row(i < last, i > 0L)`, which kotlinc reads as
  `i` given the type arguments `<last, i>`.
- Kotlin: a struct spread with arguments over it, `Row(..last, replyBranch: b)`, names each
  parameter from the spread's fields or the arguments (the later one winning, as on TS); it emitted
  `Row(*last.toTypedArray(), …)`. A spread of a computed value is reported (`let` it first).
- Kotlin: a pressed button in a `ButtonGroup` or a floating header (`.pressed(on)`) draws its
  segment's selected paint, the muted fill under the group's glass (Profile's poke), and it
  announces its toggle state.
- The Kotlin runtime's header title is drawn as React Native's PageHeader draws it: a heading in
  `headline-medium` (16/22, 500) in Bloom's display face (BlomusModernus), which React Native's
  `Text` gives a heading on a phone, through `BloomFonts.display()` (a 500 draws the Regular cut).
  It was Inter at 400.
- Kotlin: the display steps of the type ramp (`large-title-*`, `display-*`, `title-1/2/3-*`) are
  drawn in Bloom's display face, BlomusModernus, as on React Native. Bold and semibold weights take
  its Bold cut and lighter weights its Regular cut, never a synthesized bold. Before this they were
  drawn in Inter: on the Pixel 8a, Mention's sign-in banner title was 464 px wide against React
  Native's 405 px. The app's assets carry the two cuts (`fonts/BlomusModernus-Regular.ttf`,
  `fonts/BlomusModernus-Bold.ttf`); without them these steps stay in Inter.
- Kotlin: a class's field named like a function the file imports is the field in the class's
  methods. `settled[key] = v`, beside another module's `settled(_:)`, emitted
  `::settled = ::settled + (key to v)` (a function reference); it is now
  `settled = settled + (key to v)`. (Its code already shipped in 1.22.0, whose notes left it out.)
- Kotlin: `.flex("1")` and the spec's other flex tokens are drawn as grow and shrink in a stack
  (`1`, `auto` and `grow` take a weight, `initial` only shrinks, `none` does neither), instead of
  an unresolved `bloomFlex`. Outside a stack, as `.grow`, it does nothing. (Its code already shipped in 1.22.0, whose notes left it out.)
- Kotlin: the glyphs `.time`, `.user`, `.nodeTree` and `.rocket2` are in the runtime's icon set,
  for Mention's Search (a recent search, "Go to @handle"), Explore (the trend graph's link) and a
  starter pack's mark. Before, they were unresolved references.
- On Kotlin, `GroupedSection` and `GroupedSectionItem` are drawn as Bloom's React Native
  components draw them at their comfortable density.
  - **The card:** radius 28, filled as the surface layer's card (`.style(.plain)` is the card colour,
    `.style(.filled)` the secondary background). Rows are 2 apart in the colour behind the card
    (`.separator(.space)`), or set apart by a 30% hairline 16 in (`.line`), or by nothing (`.none`).
    The title is in uppercase `caption-2-semibold`, and `.caption` sits under the card. The section
    keeps 16 below it.
  - **The row:** 16 from the sides, 12 above and below, at least 52 tall. The title is 15/20 medium
    (`.destructive()` paints it in the error colour) on `.lines` lines. `.description` is on
    `.descriptionLines` lines. The row also takes `.leadingView(…)` in a 28 box, `.value(…)`, and a
    chevron when it has a press (`.chevron(…)` overrides it). The press is the row's own, at 60% while
    pressed. `.wrapControl()` wraps the control under the text when the text would be narrower than 140.
  - These used to be a plain card with full-width hairlines: rows had no glyph, value or chevron, and
    `.leadingView` did not compile.
  - Not drawn yet (reported): `.density` and `.radius`.
- Kotlin: a child that grows in a stack (`.grow()`, `.flex("1")`) now ends where its share of the
  room ends, as Yoga's flex-grow box does. Before this, the stack placed the children after it from
  the end of the grower's content, so a row's trailing chevron sat right after the text instead of
  at the row's end (99 px too far left in Mention's Who to follow invite banner on the Pixel 8a),
  and a column's footer sat under its growing body's content.
- Kotlin: the `.heartFill` glyph (RiHeartFill, a post's "Liked by …" line) and the `.broadcast`
  glyph (RiBroadcastLine, a room card's live disc) are in the runtime's icon set.
- Android now draws the download glyph used by import buttons. An emitted `Icon(.download)`
  previously referenced a missing member of the Compose runtime.
- The Kotlin backend: a menu's `.label(…)` names it (the trigger's accessibility name; the runtime's
  `Menu` takes its trigger as `trigger`), a menu row's `.subtitle(…)` is the row's own (it was taken
  for the screen's chrome and reported), and a row's `.shortcut(…)` and a menu's `.actions { }` are
  reported as not drawn yet instead of reaching kotlinc as parameters `Menu` and `Item` do not have.
- Kotlin: `.onPress(cond ? none : { … })` compiles. It is a press only when one is given, as a
  React Native host without `onPress`. Each branch of a press's ternary is a press of its own
  (a handler by name too). The `.barChartBox` glyph (a post's insights action) is in the Kotlin glyph set.
- The glyphs `.spotifyFill`, `.appleFill`, `.youtubeFill` and `.radio` on Kotlin (Mention's
  PostItem podcast card, with `.mic2`), generated from Bloom's Remix icons like the others.
- The native backend's JVM scripts (`data-`, `math-`, `color-` and `image-sources-conformance.sh`,
  `jvm-programs.sh`, `compile-goldens.sh`) and the theme engine's `kotlin-golden.sh` find Gradle's
  cache in `GRADLE_USER_HOME_DIR`, else `GRADLE_USER_HOME`, else `~/.gradle`, instead of a
  retired machine-local Gradle home. CI sets `GRADLE_USER_HOME_DIR` and is unchanged.
- On Kotlin, a `VirtualList`'s sticky rows (`.stickyIndices`) pin below the screen's floating header, as Bloom's do, instead of under it.
- Kotlin: a tab has Bloom's trigger padding (Tabs.tsx's `GEOMETRY`: underline 10 across and 8
  down, pill and filled 8 and 5; label to count 10 and 4), so a strip's tabs no longer run
  together. A strip wider than its room scrolls sideways instead of cutting its last tabs, and
  brings the chosen tab into view, centred where it can be. `fullWidth` still shares the width.
  A strip whose parent gives it unbounded width (a row that measures its children unbounded, as
  Profile's grid frame does) takes its tabs' own width instead of crashing Compose's scroll. (Its code already shipped in 1.22.0, whose notes left it out.)
- Kotlin: a trailing closure on a struct view fills its first function prop no argument names.
  Before, a view's props had no labels for the slot search, so `FlowAction(label:, pending:) { … }`
  with `var disabled = false` before `let action` passed the closure by position into `disabled`;
  it is now `action = { … }`. (Its code already shipped in 1.22.0, whose notes left it out.)
- A wrapping HStack (`.wrap()`) follows its `.justify(…)` on Kotlin, line by line beside the gap,
  as Yoga places a `flexWrap` row's lines with `justifyContent`. Its lines always sat at the start,
  so Mention's profile controls (`.wrap().justify(.end)` across the width) drew the "…" at the left
  on the Pixel 8a, where React Native draws it at the right.

## 1.22.0

### Added

- `@rest let extra: [String: JSONValue]` on a struct holds the object's other keys (Oxy's
  `UserNameResponse`, `{ first?: string; …; [key: string]: unknown }`). A `Codable` struct decodes
  the keys no other field is coded as into it, and encodes the named fields first, then the others,
  never over a named key. On TS the other keys are the object's own, as on the wire: the interface
  gains `readonly [key: string]: unknown`, a read of `extra` is the object less its named fields,
  a construction spreads it under them, and a TS value passed where the struct is expected keeps its
  other keys and needs no field for `extra`. On Kotlin it is a `Map` field. One per struct, a `let`
  of that type (B0832). The standard library adds `jsonRest` and `jsonObjectWithRest`.
- `@unknownCase(other)` on a `String`-raw `Codable` enum: a string the enum does not list decodes
  as `.other`, logged once per value (`Logger` `.debug`, category `"codable"`), so a value a newer
  server sends no longer fails the whole object. Encoding `.other` throws an `EncodingError` (new in
  the standard library, beside `encodingFailure`), since it has no value of its own. The case must
  exist, have no payload and share no other case's raw value (B0833); TS's type is still the union
  of the raw values. On Kotlin the standard library's JSON now brings `Logger` with it.
- Kotlin: a raw-valued enum (`enum Kind: String`, `: Int`) is coded by its raw value, as on TS
  (`case quote = "quote_post"` was coded as `"quote"`): its class is `BloomRawValued`, which the
  JSON runtime reads. The JVM now runs a `Codable` program (`tests/jvm/codable`) against the TS
  test's values.
- `@Environment(\.pathname) private var pathname`: the path of the route on screen (`/post/42`)
  as a `String`, drawn again when the route changes. TS reads the language router's
  `usePathname()` (expo-router's, a deck panel's own on the web), imported under a name of the
  compiler's so a file's own `usePathname` import stays its own; Kotlin reads the runtime's
  `Environment.pathname`, which the Kotlin runtime has yet to provide. The DOM renderer reports it.
- `Logger.setSink(_:)` in the standard library's Logger: every line from then on (each `Logger`'s,
  and `print`'s) goes to the app's sink, `(LogLevel, subsystem, category, message)`, instead of the
  console or Logcat; `debug` lines still only in development builds. On TS it installs the sink in
  the same runtime module the Logger writes to (import `Logger$$setSink` from the standard
  library's `Logger.bloom`, not from `@oxy.so/bloom-language`); on Kotlin it sets `bloomLogSink`.
- The Kotlin native host draws a screen's chrome as Bloom's floating `PageHeader`: `.title`, `.toolbar`,
  `.toolbarLeading`, `.onBack` and `.header(Header(…).toolbarLeading { }.toolbar { }.titleAlign(…))`
  on a screen's root become the runtime's `ScreenChrome` (the header's glass islands over the content,
  which scrolls under them); `.header(false)` leaves the screen as it is. An island's views still leave
  the chrome to their React Native host. `ButtonGroup { … }` is one capsule of glass, its buttons its
  segments. An `--android-project` build is the app's root, not islands.
- `NavigationStack(tabs:action:)`: the tab bar is Bloom's floating `BottomBar` (the 62 glass capsule,
  the selected tab's pill sliding 4 in from its walls, 21 glyphs over 9.5 labels, the tick on a press)
  with the primary action beside it (the FAB squircle in the accent's glass), and the pages scroll under
  it. A tab's `icon: "avatar"` draws the reader's avatar.
- The Kotlin runtime: Inter at each weight's real `wght` (the variable face), Bloom's default avatar for
  an avatar with no picture and no name, `Button(…).label(…)` as its accessibility name, `Icon("name")`
  for an app's own registered glyphs (`AppGlyphs`), and the chrome's glyphs (`search`, `menuLine`,
  `quillPen`, `home5`, `video`, `arrowLeft`, `equalizer`, `translate2`). A screen covered by a pushed
  one hides its window glass.
- The Kotlin runtime presents `Menu(trigger) { … }` as Bloom's menu sheet, the way React Native's
  `DropdownMenu` shows it on a phone (`SheetShell` over a detached `BottomSheet`). The sheet:
  - floats 16dp in from the sides and above the navigation bar, with a 20dp corner on the
    theme's background, and has the pressable handle;
  - blurs and dims the app behind it, as Bloom's `Backdrop` does;
  - rises on the sheet's spring;
  - closes from the handle, a press outside, Back or a pull down.
- Rows take the touch geometry: 44dp, a 20dp glyph in the quiet ink, a 10dp corner.
  - `Item` takes `.icon`, `.iconSize`, `.iconForeground`, `.destructive()`, `.disabled()`,
    `.checked(…)`, `.keepOpen()` and `.onPress`, and a choice ticks in its gutter.
  - `Section` takes `.title` and `.selection`, and is set apart from the rows beside it (`setApart`).
  - `Divider()` in a menu is the menu's separator.
  - `.menuStyle(…)` and `.presented($open)` are read. The lens menu (`.platform` on Android 13+)
    is still to come, so both styles show the sheet for now.
- `Colors.page` is a host's page fill (`colors["page"]`), kept apart from the theme's
  `background`. The stack's screens, the lenses and `surfaceFill` read it; a sheet draws on the
  background.
- `Icon(…).label(…)` gives a glyph an accessibility name.
- The Kotlin runtime has Bloom's sheet, `BloomSheet(open:onOpenChange:)`, the shell a menu, a
  picker, a dialog or a presented view goes through on a phone, as React Native's `SheetShell` over
  a detached `BottomSheetBase` draws it (geometry and motion measured on the Pixel 8a):
  - in its own window, 16dp in from the sides and above the navigation bar, with a 20dp corner
    on the theme's background and the pressable handle;
  - the app behind it blurred (Android 12+, where the device allows it), washed and dimmed, as
    Bloom's `Backdrop` does (`OverlayBackdrop`, `Modifier.bloomBackdrop`, `BloomWindowBlur`);
  - it rises on the sheet's spring and closes from the handle, a press outside, Back or a pull
    down.
- `rememberSelectionTick()`: the material's press haptic for a selection.
- `import OxyCore` of `.package("OxyCore", npm: "@oxy.so/core", from: …)`: a Bloom module an npm
  package ships (its `bloom/Package.bloom`, found in `node_modules` as Node finds the package) is
  checked from its sources and imported from the package's compiled entry (`@oxy.so/core/bloom`),
  never compiled into the app. A package without the module is B0801. React Native and web only.
- `public import { X, Y as Z } from "./M"` re-exports those names (TS's `export { X, Y as Z } from
  "./M"`, in the module and its `.d.bloom.ts`; a Bloom type as `type X`), and
  `public import { default } from "./M"` a TS module's default, so a platform shim is
  `#if os(web) public import { default } from "./Feed.web" #else … "./Feed.native" #endif`. A
  `.bloom` importer of the file, and another module's `import Api`, sees the names with their
  types; Kotlin reads the source declaration (no wrapper); `bloom fmt` and the tree-sitter grammar
  read it. A plain `import` is the file's own: an importer that named a name the file only
  imported (which TS never exported) is now B0603. TS's `export { … } from` is B0106 with
  `public import` as its help and fix.
- `.link(href)` on a `VStack` or `HStack` compiles on Kotlin: alone, a tap opens the address with
  the platform's opener (the runtime's `Modifier.bloomLink`, `none` is no link); with the stack's
  own `.onPress` the press replaces the opening and the stack is announced as a link.
- The standard library's `Dialogs`: `confirm(title:message:confirmLabel:cancelLabel:destructive:)
  async -> Bool` (true only on confirm; cancel or any dismissal is false) and
  `alert(title:message:) async` (returns once the alert closes). On React Native and the web they
  are Bloom's surfaces (`@oxy.so/bloom/surfaces`, stacked over whatever is open); on Kotlin, the
  host's dialogs (`bloomDialogs`, which the app's host installs; with none, `confirm` is false
  and `alert` returns at once).
- `TrustBadge(score).size(.xs)` on Kotlin: the runtime's `TrustBadge` composable draws the seal
  as React Native's `TrustBadge` does (a plain solid seal filling the size's box, the theme's grey
  at score 1 blending to the verified blue at 100, nothing at 0, an image named "Trust level N of
  100" in Bloom's languages, a button with `.onPress`).
  Mention's islands draw an author's badge with it.
- The Kotlin runtime's icons gain `.verifiedBadgeLine`, `.eyeOff` and `.alert` (an author's trust
  badge, a sensitive media's cover and its content-warning row).
- A view's handle: its `public func`s are what a parent holding a `ViewRef` of it calls
  (`@State private var field = ViewRef<MentionTextInput>()`, `.ref(field)` in the body,
  `field?.focus()` in a handler). A view that forwards its caller's ref declares
  `@Forwarded let ref: ViewRef<T>?` and passes it on with `.ref(ref)`; its handle is `T`'s. On TS
  a view with a handle compiles to `handleView` (`forwardRef` + `useImperativeHandle`, whose
  functions read the latest state), and its `.d.bloom.ts` exports `<View>Handle` for TSX callers.
  The DOM renderer reports B0960 for one; Kotlin's is to come.
- Kotlin: the runtime draws the glyphs `.more`, `.mic2`, `.pauseFill` and `.edit` (Mention's profile
  menu and edit action, the voice note's mic, the player's pause). `.more` draws `.moreFill` while
  its action is on.
- Kotlin: `Group { … }` draws its views where it stands, with no view of its own, as React's
  `Fragment` does on the React path. Before, the node was reported as not supported (60 files of
  Mention's corpus). Its screen chrome (`.title`, `.toolbar`) is treated as on any view.
- The native host's navigation on Kotlin + Compose (ADR 0004, N-P2): `NavigationStack(root:tabs:sheets:)`
  is the runtime's own stack (`Navigation.kt`). `push` slides a screen in (a `sheets:` route rises as a
  sheet), `dismiss()` and Android's Back (predictive on 14+) take it away, `replace` swaps the screen
  in front, and a tab's route selects its tab. A screen under another keeps its state and is neither
  measured nor drawn. A `Routable` enum carries its cases' paths (`/post/42`) for `href`.
- `BloomHttp.intercept`: an app host answers a request before the network (a bench's fixture, a test's
  server).
- The Kotlin backend draws `Row(title)` as Bloom's `Item` on a phone (the runtime's `ItemRow`):
  `.leadingView()`, the title (the size's control label type, `.lines()`) over `.subtitle()` (13 on
  16.9, the secondary text, two lines), then `.trailing()`; the size's `ITEM_GEOMETRY` or
  `.density("comfortable" | "compact")`; at least 44 tall with a press; 8 round, filled when
  `.active()` or `.selected()` (the surface) or `.highlighted()` (the muted fill); `.destructive()`
  paints the title in the error colour; pressed at 0.6, `.disabled()` at 0.5 with no press. A slot
  given only when a condition holds (`.trailing(if isActive { Icon(…) })`) is no slot otherwise.
  React Native's Android ripple is not drawn. (Its code already shipped in 1.21.0, whose notes left it out.)
- Kotlin: a node's `.trailing(if c { … })` draws its view when `c` holds (it drew nothing). (Its code already shipped in 1.21.0, whose notes left it out.)

### Changed

- A struct's `let` whose default is a `Bool`, `String` (no interpolation) or number literal is
  fixed, as Swift's memberwise init leaves it out: `let paidSubscriptionsAvailable = false` is no
  longer given at construction (B0207), and its TS type is the literal
  (`readonly paidSubscriptionsAvailable: false`), so shared types match a TS contract's literal
  field. A derived `Codable` decoder does not read (nor check) it; the encoder writes it. A `var`,
  or a `let` with any other default, is given as before.
  A TS value taken as such a struct need not have the field: the struct is a copy that writes the
  literal, never the TS object passed through.
- `?.` on a value that is never `none` (`post?.title` of a `Post`) is a warning, no longer an error:
  it is read as `.`, and its fix (`?.` → `.`) is one `bloom fmt --fix` and `bloom migrate` write
  (B0951, as a deprecated spelling's). A function value called with `f?()` that is always there is
  still an error. The Kotlin backend writes such a read as `.`, so its type stays the member's. (Its code already shipped in 1.21.0, whose notes left it out.)
- A struct's `var` tuple field is a mutable TS tuple (`coordinates: [lng: number, lat: number]`),
  and so is a tuple inside a `var`'s list or optional (`route: [number, number][]`), as a `var`'s
  list already is a mutable `T[]`: a TS contract's `[number, number]` takes a Bloom struct's value.
  A `let`'s stays `readonly`. Bloom's own construction, copies and in-place changes (`route.append`)
  cast to it where they write the field.

### Fixed

- A `[String: V]` subscript on the TS backend reads the dictionary's own keys only (`$own`, an
  own-property check): `table["constructor"]`, `["__proto__"]` and `["toString"]` are `none`, as in
  Swift and on Kotlin, not `Object`'s members. A dictionary keyed by untrusted text (a stored
  colour, a route param, an API string) could read a function back.
- A key written in place (`table[k] = v`, `updateValue(_:forKey:)`) goes through `$put`, so
  `"__proto__"` is a key like any other instead of setting the object's prototype.
- On the DOM renderer, a function that returns a view (`filterRow(languages ?? [], selected:
  language) { … }`, or a view's own `func`), including one whose view may be nothing (`-> View?`),
  and reads `@State`, a prop or a derived value is a
  region drawn again when that value changes, as SwiftUI calls it again with the body. Before, it
  ran once: it drew what the state held then (nothing before a `.task` filled it) and never
  updated. A call that reads nothing reactive still runs once.
- On the DOM renderer, a function's constant view (`func caption() -> some View { Text("…") }`)
  is built at each call. Before, it was a module constant, one element that a second call moved
  away from the first place.
- `bloom fmt --fix` keeps the parentheses a JS `slice` needs when it rewrites it to a subscript:
  `(xs ?? []).slice(0, 5)` is `(xs ?? [])[0..<5]`, no longer `xs ?? [][0..<5]` (the slice of `[]`,
  so every item was drawn), and a bound that is not one operand is parenthesised
  (`xs.slice(a ?? 0, n)` is `xs[(a ?? 0)..<n]`). A test holds the formatter to the tree of every
  expression form written as a parenthesised operand.
- A hook bound at module scope (`private let useTextStyles = createTokenStyles { t in … }`) and
  called in a view runs on every render. bloomc's memo cached the call behind its sentinel, so it
  ran on the first render only: the styles kept the first theme after a theme or scope change, and
  a hook with state would break React's hook order. A module constant named `use[A-Z]…` is now a
  hook, as a module function of that name is (B0420 outside a view member).
- `navigate(…)()` checks as a call that gives nothing (`Unit`). Arguments to it are B0207, and as a
  builder line it is B0201 instead of passing as a view.
- A `@State` instance's closures follow the render: `@State private var like = Mutation(onSuccess:
  { _, _ in toast(label) }) { … }` built its instance once, so `onSuccess` kept the first render's
  `label` (a prop, a state, the locale) for good. Each render that commits now gives the instance
  the closures it was written with that read the render (`useLatest` on TS, a `SideEffect` on
  Kotlin), and the instance, with its `isPending` and `error`, stays. It applies to any class's
  `@ObservationIgnored var` that its `init` sets from the parameter of the same name; a closure
  that reads only module values is left alone. A call in flight reports to the latest
  `onSuccess`/`onError`/`onSettled`, as TanStack Query's does. (Its code already shipped in 1.21.0, whose notes left it out.)
- On Kotlin, an `@Observable` class's `@ObservationIgnored var` is a plain field, not snapshot
  state: writing it no longer recomposes, and one set by `init` compiles. (Its code already shipped in 1.21.0, whose notes left it out.)
- A class imported from another module keeps its `private(set)` and `let` fields' rules, so
  writing one from outside the class is reported there too. (Its code already shipped in 1.21.0, whose notes left it out.)
- Kotlin: a view's async work that throws (a press that waits, `task { try await … }`, a `.task` or
  `.onAppear` body) is logged and the app keeps running, as React Native logs an unhandled
  rejection. It used to end the app: an uncaught throw in a coroutine on Android kills the process.
  The view's scope is the runtime's `rememberBloomScope()` (its throws logged) and an effect's body
  runs in `bloomCatching { … }`; cancellation still ends the work.
- Kotlin: a `let code: Binding<String>` prop passed where a binding is wanted (`InputOtp(code)`, a
  child view's `Binding` prop) passes the binding, instead of its value (`code.value`), which
  kotlinc rejected. A `@Binding var` still reads its value.
- Kotlin: a `.border()` takes its width as room in the view's layout, as React Native's does (Yoga
  lays a border out as it does a padding, on the same pixel grid). Before this, a row's
  `.border(…, .bottom)` was drawn over the row, so each bordered row was a line shorter than on
  React Native. In Mention's Who to follow and Trending lists the rows drifted about 16 px by the
  sixth row on the Pixel 8a. A fixed frame inside the border (`.frame(height:).border(…)`) still
  holds the whole box, border included.
- On Kotlin, three of the language's latest values compile and draw:
  - a glyph as a value (`NoteTip(icon: .repost)`, a `Glyph` field drawn with `Icon(tip.icon)`) is the runtime's `Icons.repost` (`IconData`);
  - `@Environment(\.safeAreaInsets)` is the std's `EdgeInsets` of the window's safe area in points (Compose's `WindowInsets.safeDrawing`, leading and trailing by the layout direction);
  - `@Environment(\.openURL)` opens a link through the platform, and `openURL(url) { accepted in … }` is told whether anything could open it.
- `bloom-native --android-project` with an application ID holding a Java reserved word
  (`org.mention.app.native`) builds: the namespace takes the word with a `_`, the ID stays.
- The project and `--runtime` carry the HTTP externs when the program compiles `HTTP` (the standard
  library is one module of many files, so the module's name never matched).
- Kotlin: `Icon(.stack)` (RiStackLine) is in the runtime's glyphs. It is the mark a profile's
  media grid draws on a post of several pictures.
- `.sticky()` draws the view in place on Kotlin, as React Native does (the web holds it at its
  scroll's edge); it was a modifier the runtime does not have, which kotlinc rejected.
- Kotlin: a view's method named as a value (`Binding(get: tab, set: go)`) is its function reference,
  `::go`, not a bare `go` kotlinc reads as a call missing its arguments.
- The Kotlin backend settles a platform variant at compile time: `.when("native") { v in … }`
  (or `.android`) adds its modifiers to the view in their place in the chain, and `.web` or `.ios`
  drops them. It no longer passes them as an argument named `when`, which did not compile. A
  variant on a `Bool` (`.when(on) { v in v.padding(.md) }`) applies its layout while the `Bool`
  holds; its paint (`.background`, `.foregroundStyle`) is reported as not covered yet. A condition the view settles as it renders (`.pressed`, `"dark"`, a
  breakpoint) is reported as not covered yet. So is a token the checker has not typed inside a
  variant, which would otherwise reach Kotlin as a plain string.
- `.aspectRatio(1)` passes a `Double` on Kotlin (`1.0`; an `Int` value converted), not a `Long`.

## 1.21.0

### Added

- A `Codable` struct's tuple field (`coordinates: (lng: Double, lat: Double)`, GeoJSON's
  `[lng, lat]`) is a JSON array of its items, in order, and TS's `readonly [number, number]`; the
  labels are Bloom's alone. Tuples of 2 to 4 items are coded, as a field or inside `[T]`, `T?` or
  `[String: T]` (the standard library's new `decodeTuple2` … `tuple4Encoder`), on TS and Kotlin.
  An array of another length is a `DecodingError` ("expected an array of 2, found an array of 3"),
  and an item's error names it (`GeoPoint.coordinates[1]`).
- Kotlin: another module's static function passed as a value (the standard library's
  `Double.decode` a derived `Codable` hands to `decodeTuple2`, `Optional.decode`, `Array.decode`) is
  a function reference (`::Double__decode`), which kotlinc requires.
- The DOM renderer draws `@Environment(\.safeAreaInsets)` and `@Environment(\.contentInsets)`
  (they were B0960): each is the runtime's getter, read `insets().bottom` where the body places it.
- The DOM renderer draws a view's keyed queries. Each `@Query(key:)`, `@Query(select:)`,
  `@Query var x = spec` and `@PagedQuery` member is the standard library's reader with no
  renderer (`observeKeyedQuery`, `observeSelectedQuery`, `observeQuerySpec`, `observePagedQuery`),
  under the DOM runtime's `$observe`, and read through a getter. It is read again when what its
  arguments read changes, and ends with the view.
- `QueryObservation<S>` and the four `observe…Query` functions in `Bloom`'s Data: a query read
  with no renderer (`state()`, `dispose()`), told to `onChange:` as it changes; `reusing:` reads
  new arguments into an observation and returns it.
- `JSONValue.null`, JSON's `null` as a value in the standard library: a query key's element or an
  object's member that TS writes `null` (`[…, id ?? null]`), where `none` is `undefined`. On the
  right of `??`, an untyped foreign value (`JSONValue`) is no longer read as an optional, so
  `x ?? JSONValue.null` keeps its `null` (it was `?? undefined`, `none`).
- **A destructuring `let` of a record pattern on Kotlin.** For example, Mention's
  `let { user, canUsePrivateApi } = useAuth()`. The value is read once, then each field it names
  becomes a `val`: a field renamed (`canPost: allowed`), a nested record (`profile: { handle }`),
  and `_` skipped. 27 of Mention's app files use one. Before this, Kotlin reported it as
  unsupported.
- A route file's screen or layout reads its props from its URL: `let id: String` in
  `app/p/[id].bloom` is the route's `id` (`""` when absent), and an optional or defaulted
  `String`, `Int`, `Double` or `Bool` is read only when the URL holds a valid one. The route
  default-exports `routeParams(Screen, kinds)`; outside a route a screen's props stay its
  caller's. A route's `Int`, `Double` or `Bool` with no default and no `?` is B0708.
- `@Spread let avatar: AvatarProps` in a 2.0 `struct X: View`: the fields of a struct or TS
  interface are props of the view, each by its own name (JSX's `{...props}`, so a TSX caller's
  flat props keep working), and `avatar` names their whole value (`Avatar(..avatar, size: .lg)`).
  This is the 2.0 spelling of 0.x's deprecated `..avatar: AvatarProps`. The Kotlin backend refuses
  it with a diagnostic instead of emitting a parameter named after the type.
- `toast.success(m)`, `.error`, `.warning`, `.info` and `.loading`: Bloom's typed toasts as
  members of the prelude's `toast`, emitted as written (`toast.error(m)`), with the callable's
  named options besides. `toast(m)` and `toast(m, type: kind)` stay the callable, its options an
  object only when one is named. A migrated app keeps each file's spelling, so the mocks its tests
  make of either one see the call they expect.
- Kotlin: the runtime has Bloom's `toast` (`so.oxy.bloom.ui.toast`): the callable and its typed
  members, with `description`, `duration`, `id` and `dismissible`. A toast goes to the app's
  toaster when its host sets `BloomToaster.show`, else to the platform's own toast.
- The Kotlin backend draws `AvatarGroup(items)` as Bloom's React Native `AvatarGroup` draws its
  `stack` and `row` layouts: each member a circle of `.size()` (a token, a number, or an app's own
  `defineTokens` avatar size), the stack's 1 dp ring in `.ringColor()` (the background by default)
  with each member a third of the size under the one before it and the first on top, the row's
  `.spacing()`, and past `.max()` (5) the `+N` disc counting `.total()` when given, or none with
  `.overflow(.truncate)`. `.initials()` gives a member without a picture its name's initial. The
  app's own members (a struct with `id`, `uri`, `name`, `displayName`, `username`, `initials`) are
  read by their fields' names. The cluster and conversation layouts, `.onPressItem`, `.hoverCard`,
  `.itemAction`, `.motion` and `.shape` are reported as not drawn yet; `.variant` (a rendition
  for an image resolver) has no effect, as Kotlin loads the URL as it is.
- `Avatar(…).size()` takes a diameter in dp too (an app's `defineTokens` avatar size, or a size
  chosen by a condition between a token and one), and `.shape(.squircle)` draws Bloom's squircle;
  its other shapes are reported.
- The Kotlin backend's data layer, the second half of Data.bloom's runtime: `@Model` stores
  (records by key, their index in insertion order, read back from the durable copy before a
  launch's first change), `Source` pages read by cursor, `Mutation.make`'s actions (an optimistic
  layer kept over the server's copy, committed or rolled back, waiting for the network while
  offline) and `Realtime` events applied once per frame, as `@oxy.so/bloom-data` does
  (`so.oxy.bloom.data`, and the `model…`, `source…`, `action…` and `realtimeListen` externs). The
  durable copy is a `Persister`; a struct record is kept in memory until its `Codable` coder reaches
  the store.
- The data conformance suite runs `test/stdlib-models.test.ts`'s and
  `test/stdlib-models-persist.test.ts`'s cases, sources and realtime on both runtimes.
- Kotlin/Compose: `DatePicker($day)` is drawn as Bloom's React Native `DatePicker` draws it on a
  phone — the 38-tall trigger, the popover as Bloom's detached bottom sheet, one month panel (326
  wide, 32 px days 12 apart, the chosen day on the primary's subtle pill, days outside the bounds
  or unavailable in the tertiary text), the editable `DD/MM/YYYY` chip and Cancel / Apply, the
  day pending until Apply. `.bounds(min, max)` (either end `none`), `.unavailable { day in … }`
  (or a function), `.weekStart`, `.locale`, `.placeholder`, `.disabled`, `.presented($open)` and
  `.labels({ cancel, apply, previousMonth, nextMonth })` are its parameters; the month, weekday
  and trigger text are formatted by the device's ICU in the Gregorian calendar, and Bloom's own
  strings come in each Bloom language.
- `Regex` works on the Kotlin backend (`bloom-native --std Regex`). The runtime's `RegexExterns.kt`
  reads a pattern as JS does and translates it for `java.util.regex`: `.`, `\s`, `$`, `^` with `m`,
  `[^]`, `[]` and a literal `{`. A match's `start` counts characters, replacements read `$1`,
  `$<name>`, `$&` and `$$` as `replace` does, and a split keeps its captures. A JVM program
  (`tests/jvm/RegexConformance.kt`) holds it to the values test/regex-swift.test.ts checks.
- Kotlin: `ScrollArea` takes `.spacing()` and `.contentMargins(edge, space)`, and lays its content
  out as React Native's content container does: a column, or a row when `.axis(.horizontal)`.
  Before, its children were stacked on top of each other in a box. `.scrollbar(.never)` is accepted,
  since Compose draws no scroll indicator. Showing one (`scroll`, `hover`, `always`) is reported as
  not supported yet. (Its code already shipped in 1.20.0, whose notes left it out.)
- Kotlin: `.borderStyle(.dashed)` and `.borderStyle(.dotted)` draw the view's `.border` as dashes
  three widths long or dots one width long, as React Native draws them on Android. This works on
  every edge or on one, with the border's corners. Before, it was emitted as an unresolved
  modifier. (Its code already shipped in 1.20.0, whose notes left it out.)
- `SettingsSection(label) { … }` on Kotlin, drawn as Bloom's React Native `SettingsSection`
  (Mention's settings pages). The label is in `body-2-medium` in the secondary text, and
  `.description` sits 2 under it in `body-2-regular` in the tertiary text, both `.inset` from the
  sides (12 by default). The heading sits 8 above the rows, which are 8 apart. `.trailing(…)` is an
  action at the header's end, bottom-aligned, 12 from the heading. An empty or absent label draws
  no heading.
- **The standard library's `KeyValueStore`, `SecureStore` and `FileStore` on Kotlin.** Before this, a program that used them didn't compile: `storageGet`, `nativeGet` and the other externs had no Kotlin implementation.
  - A `--std Storage` build now writes `StorageExterns.kt` over Bloom's own storage module's stores (`BloomStorage`'s `Stores.kt` and `Databases.kt`).
  - Those are the same SQLite table, Keystore-held key and app files a React Native build keeps the values in, so an app moving from React Native to the native host under its own application ID keeps every value.
  - `compile-goldens.sh` now compiles Storage too. (Its code already shipped in 1.20.0, whose notes left it out.)
- Kotlin: `.scrollPosition(id: $top)` on a `VirtualList` that does not page scrolls the row whose
  id is written to the top (animated, under `.refreshable` too), then writes `none` back, so each
  write is a request. An id no row has yet waits for the rows. `.screen()` on a `VirtualList`
  compiles and draws nothing (the screen's first scroll is the screen's already).
- `s.utf16.codeUnits`: a string's UTF-16 code units as `[Int]`, JS's `charCodeAt(i)` for each `i`
  (a surrogate pair is two), on TS and Kotlin. A hash TS computed from them (`h * 31 +
  s.charCodeAt(i)`, Mention's artwork accent) reads the same numbers.

### Changed

- `navigate(path, label: v)`: a label that is not one of the route's `[param]`s is the URL's query
  (`navigate("/search", q: text)` is `/search?q=…`), a string or a number as a `[param]` is. B0702
  stays for a `[param]` not given, and for a label one edit from a `[param]` the call leaves out
  (`ids:` for `[id]`: "did you mean `id`?"), reported once.
- Kotlin: the runtime's glyph set is one file per glyph (`crates/native/scripts/glyphs/<name>.txt`),
  and `Icons.kt` lists the glyphs sorted by name, so two changes adding a glyph each no longer
  conflict. A test fails when `Icons.kt` is not what `scripts/icons.py` writes.

### Performance

- A module whose only motion modifier is `.pressScale()` no longer imports
  `@oxy.so/bloom-language/motion` (the spec's `modifierFamilies`): the core renderer draws a press
  alone.

### Fixed

- `f({ clearCachedData })` where TS takes the argument unchecked (a zustand store's
  `getState().resetViewerState(…)`) compiled silently to a closure, `() => clearCachedData`, where
  the author meant JS's object shorthand. It is now B0201, whose help writes the object
  (`{ clearCachedData: clearCachedData }`) or the closure (`{ () in clearCachedData }`).
- On the DOM, `Icon(on ? .volumeMute : .volumeUp)` follows `on`: the glyph is a getter the node
  binds. Where Bloom's TS types resolve (a package with Bloom in its `node_modules`), a glyph
  component's type is a component's, so the argument was drawn as a child once and kept its first
  glyph (the post row's mute button). An icon node's glyph is now always its value.
- `.name` of Bloom's icon set where an icon is expected now reaches a ternary's branches, a list's
  elements, a record literal's fields and a dictionary's values (`leadingIcon: c ? .close : .menu`,
  `NoteTipList(tips: [{ icon: .team, … }])`, `[String: Glyph]`); each was B0212. A TS prop typed
  `BloomIconComponent` (or an app's `IconComponent`) is read as a `Glyph`.
- **Kotlin builds that use `.clipped()` compile again.** The emitter wrote `bloomClipped`, but the
  runtime had no such modifier. The view now draws its content inside its bounds (React Native's
  `overflow: "hidden"`), rounded by its `.corner(…)`, and `.clipped(false)` clips nothing.
  PostItem's quote and poll cards use it.
- **On Kotlin, an enum case named like a type no longer breaks the enum.** A payload enum's cases
  are classes nested in its `sealed interface`, so a case named `list`, `map`, `string` or `pair`
  hid Kotlin's own type of that name inside the enum. A `List<String>` in its members stopped
  compiling, and `case string(s: String)` typed its own field as the case. A case named like one of
  Kotlin's default imports, or one of the runtime's field types, now becomes a class with a `_`
  (`Route.List_`). The case names in its Codable JSON are unchanged.
- Kotlin: a `JSONValue` read by a key or an index (`page["data"]?["items"]`, `items?[0]`) compiles.
  It was emitted as Kotlin's `[]` on `Any?`, which kotlinc rejected; it now reads through the std
  JSON runtime's `bloomJsonRead`, `none` when the value has no such member or element, as on the web.
- **On Kotlin, a view whose body's root grows now grows in the caller's stack.** In a view like
  `VStack { … }.grow()` (React Native's root `flex: 1`), the root's `.grow()` used to be dropped on
  Kotlin, because Compose's weight belongs to the caller's row or column, and the view's own
  function is not in that stack. Now a call to that view in a row or column passes the weight in,
  unless the call sizes the view itself (`.grow()`, `.shrink(…)`). Profile's media grid relies on
  this.
- Kotlin: `Text(…).textCase(.uppercase | .lowercase | .capitalize)` and `.tracking(…)` (the spec's
  tracking scale, in em) compile and draw: the text is cased in place and spaced by `letterSpacing`,
  as CSS's `text-transform` and `letter-spacing` do on the web. They were emitted as unresolved
  `Tokens.*`.
- React: a view's `@State` that an async function or a `Task` reads (or a view function those
  call) is read live, as SwiftUI and Kotlin read state. `user = found; await readPosts()` now has
  `readPosts` see `found`, and a `Task` started by a press reads what the press wrote, where before
  each read the value of the render that made its closure. Such a state is held by
  `useLiveState`, and functions, `Task`s, `.task` and async `.onChange` bodies read
  `x$live.current`. An `if let`/`guard let` of it takes a `const` of the value it read, and an
  updater (`setX((x) => …)`) still reads its own argument. The render reads its own copy, as before.
- A declared function alias (`typealias RowRenderer = (String, Float, String?) -> View`) writes its
  trailing optional parameters as TS's optional ones in its `.d.bloom.ts`, so TS code that calls it
  with fewer arguments (a test's `renderPost(post, depth)`) type-checks. A callback type TS only
  writes keeps them required.
- `bloom_lang::is_token` and `bloom_lang::swift_token_name`: whether a string is a token of a set,
  and its Swift name. These are what `bloom migrate` writes only when the result checks.
- A view draws again when an `@Observable` model's computed property changes, when the model's
  class is declared in another file (of the view's module or an imported one), whether the view
  holds the model as a prop or reads it through `@Environment`. Such a member subscribed the view
  to nothing; read while the view draws it now reads every field, as its body is not checked in
  the view's file (`auth.isAuthenticated` on `OxyAuthState`, a toggle's `model.binding(for:)`);
  called only in a handler, an effect or a task it still subscribes to nothing.
- A TS value where a Bloom struct is expected is that struct as it is, not a copy, where the
  struct is a plain object at runtime (not a class, `@Transparent` or `Hashable`, each field that
  may hold TS's `null` `@jsNull`): a nested field the TS object leaves out (a DTO without
  `commerce`) is no longer read and no longer throws, the value keeps its identity (a memo's
  input, a post cache key), and a feed row is no longer copied on each render. Elsewhere the copy
  passes each nested part that is its struct already, reads a TS `null` in an optional field as
  `none`, and copies a recursive struct (`replies: [Reply]`) with a function of its own; the
  checker's fit of a recursive struct no longer overflows the stack.
- `bloomc fmt`: a comment inside an attribute's arguments (`@Query(\n  // why\n  key: k)`) is
  written once. Every run copied it again into the next element (a `@Query`'s closure), so the
  file grew by a line per run.
- An Android build from `bloom-native --android-project` carries the package's string catalogs
  (`Resources/Localizable/<locale>.json`) in its assets and registers them before the first frame,
  as `bloom build` registers them on TypeScript: `String(localized: "profile.joined")` without a
  `defaultValue` drew the key on Kotlin, and now draws "Joined". (Its code already shipped in 1.20.0, whose notes left it out.)
- Kotlin: `Button.pressed(on)` compiles and draws. A pressed button takes Bloom's selected paint
  (the palette's active state): a neutral button gets the tertiary background on a surface and the
  muted wash when plain, a toned plain or outline button gets its tone's subtle wash, and a filled
  one gets its fill 8% toward black. It announces its state as a toggle. Before, the emitter passed
  `pressed =` to a runtime `Button` that had no such parameter, which kotlinc rejected (Profile's
  poke). The new golden is button_pressed.
- Kotlin: a trailing closure now fills the first parameter not given that takes a function. Before,
  it filled the first labelled one, so `@Query(key:)`'s fetch was passed as
  `useKeyedQuery(…, enabled = { … })`. A call of another file's `init` (the standard library's
  `QuerySpec(key:, staleTime:) { … }`) now names its arguments after a skipped default, instead of
  passing them by position. BloomData's keyed queries emit Kotlin that type-checks. (Its code already shipped in 1.20.0, whose notes left it out.)
- A closure as a branch of a condition (`onLane: ok ? { go("/a") } : none`) is a lambda on Kotlin,
  in parentheses after `if (ok)`, fitted to the parameter it fills; it was the `if`'s block, whose
  value is `Unit`, so kotlinc rejected the call.
- Kotlin: `.cursor(…)` now draws nothing on any view, as on React Native for Android. Before, it
  was passed as a `cursor = Tokens.pointer` argument that no composable takes, so kotlinc refused
  the file (Mention's RightBarFooter). (Its code already shipped in 1.20.0, whose notes left it out.)
- Kotlin: `Date.formatted(_:)` honours `DateFormat.locale(_:)` and the hour's AM/PM as the
  TypeScript runtime does. The format's locale wins over `formatted`'s `locale:`, its
  `Locale.HourCycle` sets the clock (`.oneToTwelve` is "06:30 PM" in a 24-hour language), a
  two-digit hour keeps two digits, and `.hour(.twoDigits(amPM: .omitted))` writes no AM/PM. Before,
  the device's language chose the clock, so Mention's event time read "18:30" where React showed
  "06:30 PM". (Its code already shipped in 1.20.0, whose notes left it out.)
- `Embed(view)` on Kotlin: a view handed in as a `View` prop is drawn where it stands, as React
  draws the element `Embed` holds (Mention's `ProfileTabBarRow`). It used to be reported as a node
  the backend does not draw. An `Embed` of a React element (a TypeScript value) is still reported.
- Kotlin: an `EnvironmentKey` declared in another module is read from that module's package
  (`@Environment(\.oxyAuth)` in an app of OxyAccountUI's `oxyAuth`), instead of the reading
  view's package, where kotlinc found no such key.
- Kotlin: a file now imports the packages of the modules it imports, not every module's. Before,
  every file star-imported every app module. Two modules declaring the same name (Mention's
  FeedIsland and MentionPost each have `renderURL`, and MentionProfile and MentionTypes each had
  `PostUser`) made any use in a file that saw both ambiguous to kotlinc. A file that imports no
  app module still sees them all, as before (an island's host).
- Kotlin: a frame's fraction of its parent (`.frame(width: "3/4")`, React's `75%`) fills that much
  of the parent (`LengthFraction`, `fillMaxWidth(0.75f)`); it was written `Space._3/4`, three points
  divided by four, or a token that does not exist (`Space._2/3`). (Its code already shipped in 1.20.0, whose notes left it out.)
- Kotlin: the glyph `.arrowDown` is in the runtime's icon set, so a falling trend's arrow
  (Mention's TrendItemRow) compiles. Before, `Icons.arrowDown` was an unresolved reference. A golden
  draws it beside `.eyeOff` (WidgetItemMenu's "Not interested"), which #1288 added. (Its code already shipped in 1.20.0, whose notes left it out.)
- Kotlin: `guard let x` over a `let` of the same name (a `case let` binding, as in
  `case let .search(query): guard let query, !query.isEmpty else { … }`) tests the existing `val`
  for null and relies on Kotlin's smart cast, instead of declaring a second `val x` in the same
  block that kotlinc rejects as a conflicting declaration.
- Kotlin: text in Inter is drawn at its real weights. The app's `fonts/Inter.ttf` is Bloom's
  variable Inter, and the runtime now loads it once per weight (Thin to Black) at that `wght`, as
  React Native draws it. Before, it loaded only the regular face and let Android thicken it, so
  medium, semibold and bold runs were 1 to 3% narrower than on React Native, and drawn in a
  synthetic bold rather than Inter's own.
- Kotlin: a `Menu` whose trigger is a `Button` (`Menu(Button(Icon(.more)).style(.subtle)) { … }`)
  opens. The button's own press took the tap, so the menu never opened (Mention's profile menu on
  Android). As React's `TriggerSlot` does, a button in a menu's trigger runs its own `onPress` and
  then opens the menu; a loading button opens nothing.
- Kotlin: a `Menu`'s trigger keeps to the start of its stack's cross axis (the top of a row, the
  leading side of a column) whatever the stack's `.align`, as React Native's trigger does (Bloom's
  `TriggerSlot` wraps it in `alignSelf: 'flex-start'`). Mention's trend rows drew their ⋯ centred,
  one label line below React's; the menu's own `.alignSelf(…)` still overrides it.
- Kotlin: a string's or a list's own members read through an optional chain (`name?.isEmpty`,
  `tags?.first`) are written as on the value itself (`name?.isEmpty()`), not as a property kotlinc
  rejects.
- Kotlin: a raw-valued Codable enum (`enum Visibility: String { case PUBLIC = "public" }`) now
  decodes and encodes as its raw value, as on TypeScript. Before, the runtime compared and wrote the
  case name, so every live Mention post failed to decode on Android at `PostMetadataState.visibility`
  (`"public"` is not `"PUBLIC"`). Raw-valued enums implement the runtime's `RawValued`. Int raw
  values code as numbers. (Its code already shipped in 1.20.0, whose notes left it out.)
- Kotlin: `Tabs(…).pressOpenTab(.reselect)` compiles and does what React's does: pressing the open
  tab reselects the screen (`LocalScreenReselect`, a screen's scroll-to-top-and-reload, nothing when
  the screen provides none) instead of reporting the value again; `.report` stays the default.
- Kotlin: a `Task { }` in a plain function (no view around it) launches on the runtime's
  `bloomDetachedTasks` scope, fired and forgotten as on TypeScript, instead of a `scope` that only a
  view declares; inside a view it stays on the view's `rememberCoroutineScope()`. (Its code already shipped in 1.20.0, whose notes left it out.)
- Kotlin: a view built in place for a view prop (`Header(followButton: Text("Follow"))`) is passed
  as a composable lambda (`{ Text("Follow") }`). Before, the view was drawn as an argument. A
  modifier on a view value (`dot.padding(…)`, a prop unwrapped by `if let`) goes on a box around it,
  instead of on the lambda (Mention's ProfileHeader).

## 1.20.0

### Compatibility

- Emits for `@oxy.so/bloom-language` 2.12.0: the DOM renderer's Metro check and `bloom new` pin
  it, so an app on the DOM path moves the language and this compiler (1.20.0) together. `bloom new`
  pins `@oxy.so/bloom-data` 0.5.0.

### Added

- `--renderer dom` lowers `.sticky()` and `.zIndex()` on a view instead of rejecting them (B0960). (Its code already shipped in 1.19.0, whose notes left it out.)
- `EmptyView()` compiles on React and Kotlin (`so.oxy.bloom.ui.EmptyView`, which emits no layout
  node). The DOM renderer does not draw it yet (B0961).
- An exported `String`-raw enum is also a TS value of its name, the object of its cases' raw values
  (`export const FeedCategory = { PUBLIC: "public", followers: "followers" } as const`), as the TS
  enum or const object it replaces is read (`FeedCategory.PUBLIC`). A `CaseIterable` one's
  `FeedCategory$$allCases` is now the literal tuple of its raw values (`["public", "followers"] as
  const`; declared `readonly ["public", "followers"]`), still a `readonly FeedCategory[]`. (Its code already shipped in 1.19.0, whose notes left it out.)
- Kotlin: an image source that is not a URL (an Oxy file id) loads through the app's resolver, as
  Bloom's `ImageResolverProvider` does on React Native. The host registers one before its first
  frame with `registerImageResolver { id, variant -> … }` (Mention: `cloud.oxy.so/<id>?variant=…`).
  `Avatar` (and so each `AvatarGroup` face) resolves at its `variant`, `thumb` by default, and
  `Image` at full size. An id with no resolver, or one it has no URL for, is no picture: the avatar
  draws its initials. `isImageUrl` matches Bloom's (http(s), `data:`, `blob:`, `file:`, a
  root-relative path).

### Changed

- `bloom migrate --from 0.x` writes a view's `effect` members as 2.0's modifiers on its body.
  `effect(id: 0)` and `effect(id: ())` become `.onAppear { … }`, with a top-level `defer` as
  `.onDisappear { … }`. `effect(id: x)` becomes `.task(id: x) { … }`, its `defer` running when the
  task is cancelled. An `effect` with no `id:` still re-runs for what it reads, which no modifier
  can say, so it stays as it is.
- `bloom migrate --from 0.x` keeps a `@jsOptions` function's parameter labels, and writes a view's
  value refs (`@ref x = v`) as 2.0's `@State` of a `Ref(v)` read as `x.value`. A ref handed to a
  host view (`.ref(field)`, `.inputRef(field)`) becomes its `ViewRef<T>()`. (Its code already shipped in 1.19.0, whose notes left it out.)
- A struct's `var` field is a mutable property in the emitted TS (`tags: string[]`,
  `counts: Record<string, number>`, `mentions?: string[] | undefined`); a `let` stays `readonly`.
  A TS reader that writes the struct (a backend's document) now type-checks. Where Bloom gives a
  `var` list a list of its own (`readonly T[]`), the value is cast (`(tags as string[])`), with no
  copy; Bloom's own writes still copy. Bloom hands lists over shared, so TS code that writes a
  `var` list in place must own it (copy it first).
- TS code that builds such a struct with a `readonly T[]` in a `var` list field now needs a copy
  (`[...tags]`) or a cast (`tags as string[]`). (Its code already shipped in 1.19.0, whose notes left it out.)

### Fixed

- `bloom-lang-dts` writes no `Name.d.ts` for a platform split under the app's routes (`app/` or
  `src/app/` under `--root`): Expo Router took `you.d.ts` for the route `/you.d`, and nothing imports
  a route by its bare path. A split file it wrote there before is removed; `you.d.bloom.ts` is
  still written.
- A `public struct X: Screen` outside the app's routes is imported by another `.bloom` file (a
  migrated route that renders it): B0603 "has no `pub` item" before. Drawn there, it is mounted as
  the component it is (`Embed($jsx(X, { … }))`), as the screen's own file mounts it. A route's
  screen stays its default export, which no module imports by name.
- Kotlin: a view's `.onDisappear { … }` (a `defer` at the top of a view effect) runs when the view
  leaves or the effect's id changes, as on React, and no longer as soon as the view appears. The
  effect now waits for its cancellation (`awaitCancellation()`) before its `finally`.
- A module whose `path:` leaves the package's directory (`.module("MentionTypes", path:
  "../types/Sources/MentionTypes")`) reads each of its files once. Before, a file was its own
  sibling under the `..` spelling, so every declaration was B0807 ("also declared in" itself). (Its code already shipped in 1.19.0, whose notes left it out.)
- A slider's `.valueFormat { v in … }` and `.onCommit { v in … }` type `v` as the slider's value
  (a `Double`; a range slider's `[lower, upper]`), so `v.rounded()` lowers to `Math.round(v)`. It
  was left as `v.rounded()` in the TS output and threw when Mention's feed settings page drew.
- A Bloom method JS has none of (`rounded`, `truncated`, `clamped`, `formatted`, `lowercased`,
  `uppercased`, `trimmed`, `hasPrefix`, `hasSuffix`, `toInt`, `toFloat`, and a list's
  `enumerated`, `compactMap`, …) on a value Bloom could not type (an untyped closure parameter, a TS
  `any`, `number` or `string`) is error B0601, with the fix (give the value its type), instead of
  output that throws at run time.
- Kotlin: `defineTokens(color: { white: "white" })`, the labelled call of its one object parameter,
  is the same token table as `defineTokens({ color: { white: "white" } })`. Before, each token was
  read as a scale and reported as one that is not a record literal.
- Kotlin: an enum case named by a Kotlin modifier or soft keyword (`external`, `contract`, `data`,
  `value`, `open`…) now compiles. Its entry is declared backticked, and uses (`Mode.external`)
  stay as written. Before this, kotlinc read the entry as a modifier and the whole enum class
  failed to parse. Mention's shared job enums had two such cases. (Its code already shipped in 1.19.0, whose notes left it out.)
- Kotlin: a view's own `func` given to `.onPress` by name (`.onPress(openAbout)`) now compiles on
  a node, on a view's press modifier and on a run of text. It is called from a lambda, and an
  `async` one is launched in the view's coroutine scope; before, the emitter passed the name of a
  Kotlin local function, which kotlinc rejects. A closure-typed prop is still passed as it is. (Its code already shipped in 1.19.0, whose notes left it out.)
- Kotlin: a `return` inside a `.task`, `.onAppear` or an effect member (`if isCancelled(error) { return }`
  in its `catch`) leaves the effect, `return@LaunchedEffect`, instead of a bare `return` kotlinc
  rejects inside the composable. (Its code already shipped in 1.19.0, whose notes left it out.)
- Kotlin: a colour token at an opacity written as text (`"primary/10"`, inside a ternary too) is
  the role's colour at that alpha. Before, it was emitted as `Colors.primary/10`.
- Kotlin: a view held in a `let` in a body (`let row = HStack { … }.padding(…)`) is drawn where
  it is used, with the modifiers each use adds (`row.border(…)` in one branch, `row` in the
  other). Before, Compose held it as a value and called it (Mention's TrendItemRow).
- Kotlin: `defineTokens({ space: { … }, avatarSize: { … }, color: { … }, leading: { … } })`,
  an app's own tokens, is an object per scale, read as `sizes.space.trendW`. Lengths are `Dp`, a
  leading a `Double`, and a colour the one its text names (a hex, `rgb()`/`rgba()`, `white`,
  `black`, `transparent`). A `motion` token is reported. Before, the record was refused. (Its code already shipped in 1.19.0, whose notes left it out.)

## 1.19.0

### Compatibility

- Emits for `@oxy.so/bloom-language` 2.11.0: the DOM renderer's Metro check and `bloom new` pin
  it, so an app on the DOM path moves the language and this compiler together. `bloom new` pins
  Bloom 24.2.0, this compiler (1.19.0) and `@oxy.so/bloom-data` 0.4.0.

### Added

- **The launcher icon.** Package.bloom's `app: App(…)` sets it, and every Android build writes it
  from the same list: React Native's (`bloom build android`), the native host's
  (`bloom-native --android-project`, which had no icon at all) and a store release.
  - `adaptiveIcon: AdaptiveIcon(foreground:background:monochrome:)` is Android's adaptive icon,
    as Expo's `android.adaptiveIcon` writes it. The background may be a colour, and the
    monochrome layer is the themed icon.
  - `icon:` may also name an icon pack's directory, whose `android/res/` mipmaps are copied as
    they are.
  - Bloom scales each PNG to its density's size: 48dp icons and 108dp layers, from mdpi to
    xxxhdpi.
  - The manifest names `@mipmap/ic_launcher` and `@mipmap/ic_launcher_round`.
  - `bloom init --adopt` reads `android.adaptiveIcon`.
- **The native host's project** takes the app's name under the icon (`displayName:`, instead of
  `<Name> Compose`), its `versionCode` (`build:`) and its `versionName` (`version:`) from the
  same `App(…)`. (Its code already shipped in 1.18.0, whose notes left it out.)
- The spec's tables hold `AppLayout`'s `.sidebar()`, `.activeDestination()`, `.navFrom()`, `.contentMaxWidth()`, `.reserveBottomBarSpace()` and `.panelAppearance()`, a `Panel`'s `.resizeLabel()`, a `Sidebar`'s `.primaryAction()`, the `AppShellMenuButton` node and the space `'520'`.
- `@Environment(\.contentInsets)`: the room a full-bleed view keeps clear, as the std's
  `EdgeInsets`. That is the safe area plus the chrome the screen draws over its content (its
  header, the bottom bar), resting values, with no keyboard, and the safe area alone outside a
  screen. Mention's Videos reel keeps its caption clear of the floating bottom bar with it. Kotlin
  (the native host's chrome insets) and the DOM (the shell's measured chrome) follow in their own
  PRs.
- `--renderer dom` lowers a dialog's `.message` and `.buttons`. (Its code already shipped in 1.18.0, whose notes left it out.)
- `modelStore(_:key:codec:persist:)`: a `Codable` `@Model`'s derived `T.store` now passes its codec
  (`T.self`). The data layer's `modelRegister` receives `encode`/`decode` closures built from it,
  so a store that keeps records as text (Kotlin's SQLite persister) can write them and read them
  back. The web keeps its JSON persister and ignores them. A model that isn't `Codable` passes
  no codec, as before. (Its code already shipped in 1.18.0, whose notes left it out.)
- `@PagedQuery(nextPage:)` gets the page params, as TanStack Query's `getNextPageParam` does:
  `(lastPage, pages, lastPageParam, pageParams) -> P?`, so a cursor already read can end the pages.
  A closure that takes only the first two (`{ last, _ in last.next }`) still fits. (Its code already shipped in 1.18.0, whose notes left it out.)
- `EdgeScrim(edge)` is checked: one positional `scrimEdge` token (`.top`, `.bottom`) or a value of
  the set (B0207 for a label, B0502 for another token, B0503 for another count), and `.color(…)`
  takes a colour token there, where a badge's `.color` takes an accent tone. Its height is a named
  Double through `.frame(height:)` (`let scrimHeight: Double = 96`).
- The DOM renderer draws `EdgeScrim` and its `.color`.
- Kotlin: `EdgeScrim(edge = Edge.bottom, color = …)` draws a vertical `Brush` with Bloom's
  smoothstep stops (`SCRIM_STOPS`), the colour's own alpha under each stop's; its colour is
  `Colors.surfaceFill` unless `.color` names one.
- `@MainActor` (Swift's global actor) on a `final class` or a `func`: its state and work stay on
  the main thread (oxy-core-bloom-2's G9, for `@oxy.so/core`'s HttpService).
  - Main-isolated code calls the class's members and reads its `var`s in place. That code is the
    class's own members, a `@MainActor` function, a view's body, members and handlers, and any
    synchronous closure or task started in one. A `Task.run` there inherits the actor.
  - An async closure written there is not isolated, because an actor may run it on its own
    thread. It reaches the class with `await`.
  - These rules cover instance members. A class's `static` members aren't checked yet.
  - Elsewhere a member call or a `var` read takes `await`, which hops to the main actor. An
    `async let`'s value counts as awaited, since its child task awaits it. In a synchronous
    function off it, it is B0404. A `let` is read anywhere.
  - On an `actor`, a struct or an enum it is B0106.
  - TS: the class is emitted byte for byte as without it, so a `@jsClass` one keeps a synchronous
    TS API. A hop is an `await`.
  - Kotlin: the work runs on the runtime's `BloomMain.dispatcher` (`Dispatchers.Main.immediate`,
    which a JVM program sets itself), through `mainIsolated` and `spawnMain` (`MainActor.kt`).
- Kotlin: an actor's or a `@MainActor` class's method may `return` after an `async let`. That
  form was refused as "a `return` after an `async let` in a nested block".
- The standard library's `Pasteboard` (UIKit's `UIPasteboard.general`):
  `await Pasteboard.general.setString(text)`, `await Pasteboard.general.string()` (`String?`)
  and `hasStrings()`, Bloom's own on every platform with no Expo module: Android's
  `ClipboardManager` and iOS's `UIPasteboard` through Bloom's native module `BloomPasteboard`,
  and the web's `navigator.clipboard`. A test or a server keeps it in memory. During a port, an
  app on React Native without Bloom's native layer hands its own clipboard to
  `Pasteboard.install(clipboard)`. It replaces `expo-clipboard` in migrated `.bloom` files.
- The native interface is its own std file (`PasteboardNative.bloom`), which no module imports: the
  native sidecar calls its bridge, so a web build (the DOM renderer's included) carries no
  TurboModule. (Its code already shipped in 1.18.0, whose notes left it out.)
- The Kotlin backend's data layer, the first half of Data.bloom's runtime: `QueryCache` and the
  keyed and paged readers of `@Query(key:)` and `@PagedQuery` (`so.oxy.bloom.data`, a port of
  `@oxy.so/bloom-data`'s query layer), and the `query…` externs of `extern module "./models"`
  (`std/DataExterns.kt`), written for a program that compiles `--std Data`. Fetches are coroutines
  (cancelled with their `TaskSignal` when the last reader leaves, on `cancel` and when a refetch
  supersedes them) and every rule is the TypeScript runtime's: one fetch per key, `staleTime`,
  retry with backoff, `gcTime`, refetch on focus and on an interval, `keepsPrevious` and
  `placeholder`, `invalidate`'s scopes, optimistic writes rolled back, structural sharing.
- A conformance suite for the two runtimes: each `crates/native/tests/data/*.scenario` runs on
  `@oxy.so/bloom-data` (`test/data-conformance.test.ts`) and on the JVM
  (`scripts/data-conformance.sh`, run by `jvm-programs.sh` in CI), and both must print its `.out`.
- `bloom-native emit` builds a package from its manifest's `.app` and `.module` targets. An app
  target at the package root (`.app("Mention", path: ".")`) builds natively, including the files
  in its subdirectories, which the React Native build already compiled. Each file has its own
  Kotlin file name (`app/(tabs)/index.bloom` → `app_tabs_index.kt`). A `Sources/` directory with
  no target still builds as before.
- A new target argument, `nativeExclude: ["components/Batches", "app/web.bloom"]` (on `.app` and
  `.module`), lists the files and directories the native build leaves out. Paths are relative to
  the target's directory, like SwiftPM's `exclude:`. The React Native and web builds still
  compile them, so an app can build natively while its files move to the native backend one at a
  time. (Its code already shipped in 1.18.0, whose notes left it out.)
- The Kotlin backend draws the sign-in screens' form nodes as Bloom's React Native components draw
  them on Android: `TextField` and `SecureField` (the filled shell, its outline and focus ring,
  invalid and disabled paint; `.contentType()` as the platform's autofill, `.keyboard()`,
  `.inputMode()`, `.autocapitalize()`, `.autocorrect()`, `.submitLabel()` with `.onSubmit`,
  `.autoFocus()`, `.focused()`, `.maxLength()`, `.placeholder()`, `.icon()`, `.trailingIcon()` and
  `.revealable()`), `Field` (label, description, error; its control takes its name and state),
  `Label`, `InputOtp` (one platform input under the boxes, so a paste and the SMS code autofill fill
  them all), `Admonition`, and `Divider` with a label, `.lineStyle()`, `.align()`, `.spacing()`,
  `.tint()` and `.axis()`. `Button(…).loading(busy)` hides the label under the platform's spinner.
- A modifier written as a trailing closure (`.onSubmit { … }`, `.onComplete { code in … }`) is the
  node's action on Kotlin.
- The Kotlin runtime's `BloomPlatform.context` (`so.oxy.bloom.std`): the application `Context` for an app's `extern native` objects, set by a manifest provider (`BloomPlatformInit`) as the app starts, both in an app `bloom-native` writes and in one that links `:bloom-islands`.
- `bloomNative { … }`, which an `extern native` call goes through: a platform failure that would be a trap in Bloom code (a `NullPointerException` in the object) is a Bloom error a `catch` sees (`BloomNativeError`); other exceptions pass as they are.
- `bloomOnMain(listener)`, which an `extern native` module's events go through: delivered on the main thread on Android, so a listener may write state a view reads. (Its code already shipped in 1.18.0, whose notes left it out.)
- Kotlin/Compose: Mention's row modifiers.
  - `.justify(…)` on `HStack`/`VStack` spreads the children over the room the stack has, as CSS's
    `justify-content` does beside its gap (`between`, `around`, `evenly`, `center`, `end`).
  - `.margin(edge, size)` is room outside the view.
  - `.role(…)` sets what a screen reader calls the view.
  - `.pressFade(…)` fades the view while its `.onPress` is pressed, as React Native's
    TouchableOpacity does (0.2 without a token).
  - A `ScrollView`'s `.contentView { v in v.padding(…).spacing(…).align(…) }` lays out its content,
    with tokens written as text too.
  - A length token of the space scale (`.frame(minHeight: "44")`) is that space. (Its code already shipped in 1.18.0, whose notes left it out.)

### Changed

- `bloom check`'s summary now says how many files it skipped because they are unchanged since the
  last check: `checked 1 of 8 files (7 unchanged since the last check)`. A cached run used to
  read "checked 0 of 8 files", as if nothing had been looked at. (Its code already shipped in 1.18.0, whose notes left it out.)

### Fixed

- A member named `error` is read and written through implicit `self` in a method that has a
  `do`/`catch`. Before, the catch's implicit `error` hid the member in the whole method, which gave
  B0202 "cannot find `error` in scope" on `error = …` in the `do`. A catch's error, Swift's
  implicit `error` or a named `catch let e`, is now a name of its own body alone.
- Kotlin: a struct with no fields is constructed as the `data object` it's emitted as
  (`throw BloomError(Failure)`). Before, the emitted `Failure()` didn't compile. (Its code already shipped in 1.18.0, whose notes left it out.)
- `navigate(…)` in a DOM build lowers to the DOM runtime's `$navigate` (a same-tab document
  navigation), not the React router, which pulled React's hosts into the bundle and failed late
  in Bun. Anything else that imports the language's router in a DOM build fails with a message
  that names the module and says what to write instead.
- On Kotlin, a node the runtime does not draw yet, inside a chain's base (`(t != none ?
  EmptyState(t) : EmptyState()).style(.compact)`), is reported as uncovered. Before, it was emitted
  as an unresolved call that kotlinc refused. A constant of the app named after a node
  (`let EmptyState = EmptyStateView`) no longer hides the node it shadows. (Its code already shipped in 1.18.0, whose notes left it out.)
- `bloomc build --lib`: an `@Observable` class's store is now the library's own copy of the
  language's React-free `Observable` (`std/Bloom/language/observable.js`), as its string helpers
  already were. Before, the class imported it from `@oxy.so/bloom-language/core` (React's entry)
  or `/dom`. A library with models now needs no `@oxy.so/bloom-language` and brings no React, under
  either renderer and either `--emit`. Views observe a model through its
  `$subscribe`/`$version`, so a library's model is observed as the app's own are. (Its code already shipped in 1.18.0, whose notes left it out.)
- A struct from another file or module can now be built without a field whose default is not a
  literal (`warningLabels: WarningLabels = WarningLabels()`, `[String]()`, `Date()`). Before, the
  field was demanded (B0206 "needs `warningLabels`"). On TS, the declaring file exports each such
  default as a function (`FeedPost$$default$warningLabels`). Construction elsewhere calls it, so the
  default is evaluated where it was written, with that file's private names. On Kotlin, the data
  class's own default applies.
- A view exported under a language node's name (`public let EmptyState = EmptyStateView`), in a
  module that also draws that node (`EmptyState(…)`), no longer declares the name twice. Babel
  refused that with "Duplicate declaration". The binding is now the module's own
  (`const EmptyState$module`), exported as `EmptyState`, beside the node's import. A module that
  doesn't import the node keeps its plain `export const`. (Its code already shipped in 1.18.0, whose notes left it out.)
- A `Divider` on Kotlin is Bloom's: 1 px in the input outline colour, as React Native draws it
  (it was a 0.5 px line in the border colour).
- Kotlin/Compose: `String(localized: "key", count:, args:, defaultValue:)` compiles. It is the
  standard library's lookup, as the TypeScript backend lowers it; an `Int` count widens to the
  `Double` it takes. Every Mention string is written this way.
- Kotlin/Compose: a function or a view's member returning `View?` draws its view where it is
  called, as `-> View` already did: `return none` draws nothing, and `return v` draws `v`. A
  `c ? Text(…) : none` (or `: Text(…)`) draws its branch. (Its code already shipped in 1.18.0, whose notes left it out.)
- Kotlin: `.horizontalSpacing()` and `.verticalSpacing()` on a stack compile and draw.
  - A wrapping HStack's gap between children is `.horizontalSpacing`, and its gap between lines
    is `.verticalSpacing`. These are CSS's `columnGap` and `rowGap`; a profile's meta line uses
    them.
  - A VStack's gap between children is `.verticalSpacing`.
  - Before this, the emitter wrote `Tokens.*` arguments that the runtime's stacks didn't take.

## 1.18.0

### Compatibility

- Emits for `@oxy.so/bloom-language` 2.10.1: the DOM renderer's Metro check and `bloom new` pin
  it, so an app on the DOM path moves the language and this compiler (1.18.0) together.

### Added

- The DOM renderer draws `if let` in a view's body (was B0960), Swift's condition list too
  (`if let list = names, list.count > 0`) and `if let x` shorthand. Each unwrapped value is a
  computation, so the arm is drawn again only when the condition changes, and what it draws from
  the name follows the value while it stays drawn. `if case`, and an `if let` that destructures,
  are still B0960. (Its code already shipped in 1.17.0, whose notes left it out.)
- Kotlin: the standard library's `Logger` runs natively (`LoggerExterns.kt`, written into a
  project that uses it).
  - A line goes to Logcat under `subsystem:category` at its level's priority.
  - With a sink installed (`bloomLogSink`, a crash reporter or a test), every line goes there
    instead, as the TypeScript runtime's `setLogSink` does. `print` goes to the same sink.
  - `debug` lines are kept only in a debuggable build. The generated activity sets
    `bloomDevelopment`.

### Changed

- `bloomc build --lib` compiles the language's grapheme rules (`grapheme-rules`, `uax29`) beside
  its string helpers, as the language now keeps them in modules of their own.

### Fixed

- `bloom build web --renderer dom` checks only the page's own modules: the view `--view` names
  and every module it reaches. It no longer checks the whole package first without TS imports,
  so a module still in migration mode elsewhere in the package does not fail a page that never
  reaches it. The page's warnings are reported as before.
- `@Environment(\.feedMode)` reads an `EnvironmentKey` that another file of the module declares.
  It was B0202 ("no environment value `\.feedMode` in scope"), because the key path's name was
  never imported. The key's value type now crosses the import too, so `mode == .api` resolves the
  enum without naming it. (Its code already shipped in 1.17.0, whose notes left it out.)
- A view's memo is the same whether or not a TS component's declarations resolve. A view
  expression that calls nothing, such as a component named by reference (`liked ? RiHeartFill :
  RiHeartLine`) or a prop holding a view, is a read like any other: it takes no cache slot of its
  own, and a node given one is still a leaf. Before, a checkout with Bloom's `lib` built compiled
  PostRow to `$c(29)` and one without it to `$c(27)`, which read as a flaky golden.
- Kotlin: an actor's calls run in the order they were made, as on TS. An idle actor starts its
  serial executor after its caller's turn ends, so three `async let`s queue before the first one
  runs, and a call that yields goes behind them. Under load, the first call used to run and yield
  before the others were queued, and the actor-reentrancy traces changed with the runner.
- Four Kotlin emitter bugs found by oxy's sign-in checks (`OxyAccountUIChecks`), which now print the
  TypeScript backend's 74 lines on the JVM: `do { }` with no `catch` is a scope (it was a `try` with
  none, which Kotlin rejects); a `var` that shares its name with a function of the program or the
  standard library (`var digits` beside `digits(_:)`) is the local when assigned and in `+=`, not a
  function reference; a class's `static let` is hoisted under the class's name as a struct's is,
  which is how its uses were already written; and `var x` beside `func setX(_:)` (or `getX()`) gives
  the accessor another JVM name instead of clashing with the method. (Its code already shipped in 1.17.0, whose notes left it out.)

## 1.17.0

### Compatibility

- Emits for `@oxy.so/bloom-language` 2.10.0: the DOM renderer's Metro check and `bloom new` pin
  it, so an app on the DOM path moves the language and this compiler together. `bloom new` pins
  Bloom 24.1.0, this compiler (1.17.0) and `@oxy.so/bloom-data` 0.3.0, the runtime of
  `QueryCache.shared.configure(…)` and `persists:`.

### Added

- `--renderer dom` lowers `Menu`, `Item` and `Section` and their own modifiers (`Submenu` and
  `.actions` stay B0960), and a `Glyph` value in a module built for the DOM is the DOM's glyph
  (`/dom/glyphs`), not Bloom's React icon. A test holds every node and modifier the emitter lowers
  to an export of the runtime.
- `@jsNull` on a function type's parameter: `let onSelect: (@jsNull String?) -> Void` is declared
  `(p0: string | null) => void`, and calling it passes `none` as `null`, as a TS callback handed in
  reads it (a `useState<string | null>` setter). Elsewhere in a type, or on a parameter that is not
  optional, it is B0106.
- A `@jsNull` field defaulted to `none` (`@jsNull var boosts: Double? = none`) is declared optional,
  `boosts?: number | null`, so a TS caller may leave it out; Bloom's own construction writes `null`.
- `QueryCache.shared.configure(staleTime:gcTime:retry:retryIf:refetchOnFocus:)`: the app's defaults
  for every key's readers (react-query's `defaultOptions.queries`), set once as it starts.
- An `@PagedQuery` with no declared page type takes it from its fetch, so `nextPage:`'s `lastPage`
  reads the page's fields (Mention's `getNextPageParam`).
- `@Query(key:, persists: false)`, `@PagedQuery(…, persists: false)` and `QuerySpec(persists:)`: a
  key an app's query persister keeps out of storage; an installed react-query client's copy of it is
  made with `meta: { persist: false }`.

### Changed

- Checks a stack's `.avoidsKeyboard(behavior, offset?)` against the spec: a `keyboardBehavior` token, then a padding token or a number computed at render; a written-out number is rejected with the token to write, and only a stack takes it.

### Documented

- The island contract in `docs/native-runtime-api.mdx`, as the hosts implement it: keyed islands
  (`islandKey`; `BloomIslands.setProps`, `setTheme` and `prepare`; intents as
  `BloomIslandEvent` with the press anchor), a key per screen and its bounds (parked and
  prepared compositions), the theme an island draws in, a screen's header as
  `VirtualList.headerContent`, and the material in an island. (Its code already shipped in 1.16.0, whose notes left it out.)

### Fixed

- `await` covers the whole postfix expression, as Swift's does. In `try await api.get(…).data`,
  `await load()[0]` and `await fetch().next?.uppercased()`, the call is awaited and the member,
  subscript or method is read on its value. This was B0205 ("`async Answer` has no member `data`").
  It emits `(await api.get(…)).data` on TypeScript and the plain suspend call on Kotlin.
- A struct or class declared with no stored fields takes an `init` that sets nothing
  (`final class Mailer { public init() {} }`), as Swift's does, where it was B0405 "`init` ends
  before it sets `self`"; an enum's `init` still sets `self` whole.
- A record's declaration (`.d.bloom.ts`) takes a React element in a view field, and in a callback
  field's result, as a view's slot does (`headerActions: Child | ReactElement`), and `null` in an
  optional view field: TS builds Bloom records with elements (a profile's chrome, a player's
  surface), which the runtime draws as it draws a node.
- `bloom-lang-dts` writes the declarations of a file that tests `#if os(…)`, where it failed with
  B0112 because the run names no platform. It builds the file for `web`, `android` and `ios` and
  writes their declarations when they agree, which they do when the branches are inside bodies
  (Mention's AccountInfoScreen and FeedHeader). When the exports differ by platform, it says so
  and fails, since one `.d.bloom.ts` types the module on every platform.
- A generic TS type given its arguments keeps them: `var textInputRef: Ref<MentionTextInputHandle>?`
  (React's `Ref`) is `Ref<MentionTextInputHandle>` in the view's `.d.bloom.ts` and its TypeScript,
  where it was the bare `Ref`, so a TSX caller's `textInputRef={(el) => …}` had an implicit-any
  parameter (TS7006). The declarations import what the arguments name.
- On Kotlin, a `catch` and `try?` see a coroutine's cancellation again, as Swift's see `CancellationError` (1.15.0 rethrew it before the `catch` ran): `TaskGroup.values()` cancelled while it waits cancels its tasks instead of leaving them running. Traps (a failed `!`, an index out of range, overflow, a failed cast) still pass every `catch`. (Its code already shipped in 1.16.0, whose notes left it out.)
- On Kotlin, a closure or function with fewer parameters than the function type it is passed as compiles, as on TypeScript: the lambda takes the rest as `_` (`h { a, b in a }` for a four-parameter callback), and a function value is called from a lambda that takes them all (`h(two)`).
- On Kotlin, three of the language's latest values compile and draw:
  - a glyph as a value (`NoteTip(icon: .repost)`, a `Glyph` field drawn with `Icon(tip.icon)`) is the runtime's `Icons.repost` (`IconData`);
  - `@Environment(\.safeAreaInsets)` is the std's `EdgeInsets` of the window's safe area in points (Compose's `WindowInsets.safeDrawing`, leading and trailing by the layout direction);
  - `@Environment(\.openURL)` opens a link through the platform, and `openURL(url) { accepted in … }` is told whether anything could open it.

## 1.16.0

### Compatibility

- Emits for `@oxy.so/bloom-language` 2.9.0: the DOM renderer's Metro check and `bloom new` pin
  it, so an app on the DOM path moves the language and this compiler together. `bloom new` also
  pins this compiler, 1.16.0, and `@oxy.so/bloom-data` 0.2.0, the runtime of `@Query(key:)`.

### Added

- Bloom IR lowers view bodies from the native backends' tree (`backend::native_tree`, through
  `CheckResult::ui_forms`), so a patched body draws what the AOT body draws (a `List` is a
  `List`). P042 is retired: a changed view body now patches, flagged `row` when it is a list's row.
- Bloom IR v1.1 and Bloom Updates' compiler half (ADR 0004, D4; [docs/bloom-ir.mdx](../docs/bloom-ir.mdx)):
  `bloom ir` lowers a package to Bloom IR, a register bytecode whose registers each have one kind,
  for the Bloom VM. It reports what it does not cover yet (`--text` prints the IR, `--out` writes
  `.blir` modules). `bloom abi` writes a store build's ABI record: its functions, heat, types'
  layouts, views' states, natives and capabilities, identified by its hash. `bloom patch --abi
  <record>` compiles what changed into a package of a canonical manifest ready for an Ed25519
  signature, zstd modules and deltas. It flags patched code that runs per render, per row or per
  frame, and refuses new natives, permissions, URL schemes and native modules, changed native
  signatures, and new layouts outside `--cold-start`.
- The patch compiler keeps startup loops AOT: a function that runs in a loop while the app draws
  its first frames (a state initializer's `map`, a constant's, an effect's, and what they call) has
  the heat `startup`, and a patch that changes one is refused (P060), since in the Bloom VM it would
  slow the cold start the patch gates hold to the store build's. IR 1.1 adds `IS` (a `catch` of a type's errors tests the error's type first) and `SPAWN_LET`: an
  `async let` child starts on the running task's executor, in order, and `SPAWN` stays a
  `Task { }`'s task of its own. (Its code already shipped in 1.15.0, whose notes left it out.)
- Swift's `callAsFunction`: a value whose type declares it is called as a function (`add(2)` is
  `Adder$callAsFunction(add, 2)`), its overloads chosen by the call's labels, `async` and
  `throws` included.
- `DocumentPicker.pick(_ types: [UTType], allowsMultiple:)` in the standard library: the system's
  document picker as Bloom's own platform API, with no Expo module. Android opens the Storage
  Access Framework (`ACTION_OPEN_DOCUMENT`) through Bloom's native module `BloomDocuments`, iOS
  `UIDocumentPickerViewController`, and the web a hidden `<input type="file">`. Each pick is a
  `PickedDocument` (`url`, `name`, `size`, `mimeType`). During a port, an app on React Native
  without Bloom's native layer hands its own picker to `DocumentPicker.install(picker)`.
- `PickedDocument.release()` lets go of what the platform holds once the app is done with a
  document: on the web, its `blob:` URL (the file stays in the page's memory until then).
- The native interface is its own std file (`DocumentPickerNative.bloom`), which no module imports:
  the native sidecar calls its bridge, so a web build (the DOM renderer's included) carries no
  TurboModule.
- The DOM renderer draws a view that reads an `@Observable` model (this was B0961). This
  covers a model held in `@State`, given as a prop, or held in a member, and Bloom Data's
  `Mutation`.
  - Each such model is read through `$observed` with the fields the view reads, so a `$set` of
    one of them redraws what reads it, and nothing else.
  - A model class compiled for the DOM extends `Observable` from `/dom`.
  - A model bound in the body is B0960 for now.
- `bench/noreact` gains an `Observed` screen. Parity is 0, light and dark. Presses (Add, Add,
  Reset, Add) give the same texts on both paths. Initial JS is 9.1 KiB min on the DOM, against
  2,494 KiB on React. (Its code already shipped in 1.15.0, whose notes left it out.)
- The DOM renderer draws `@Environment(\.openURL)`: the runtime's `openURLAction`, a function
  rather than a getter, called as SwiftUI's `OpenURLAction` is (`openURL(url)`, `openURL(url) {
  accepted in … }`). This was B0960.
- `@jsClass` on a `final class` or an `actor` (in the `@jsOptions` and `@jsNull` interop
  family) emits a real JS class, so TS keeps a library's class API, as
  `new HttpService(config).refreshAccessToken(reason)`.
  - Its constructor runs `init` on the object `new` made, each field default once (an
    `@Observable` one's base first).
  - Its public methods and static members are on the prototype and the class, each calling
    the lowered function Bloom calls.
  - A public computed property is a getter, with a setter when it has one.
  - Its `.d.ts` is a `declare class` with its public stored properties only, each member's
    types spelled out.
  - Bloom's callers and the native backends are unchanged.
  - B0106 covers it on a struct, on a generic class, on a public method with two public
    forms, and on an `init?` (ADR 0004 G3).
- `bloomc build <package> --out <dir> --lib`: a package that draws no view as a plain npm
  library (ADR 0004 G2).
  - Each module is JavaScript (`X.js`, its types erased by Oxc) beside its declarations
    (`X.d.ts`).
  - The standard library it reaches is compiled into `std/Bloom/`, with the language's string
    helpers and the types its declarations name. The library needs no `@oxy.so/bloom-language`,
    React or Expo.
  - Every relative specifier names a `.js` file, so Node runs the output as it is and tsc
    (`nodenext`) reads it as any package.
  - A platform alternative (`X.web.bloom`) is the file of the build's `--platform`; the
    package's string catalogs are registered by the library's runtime. A `package.json` already
    in the output that is not `"type": "module"` is refused before anything is written.
- `--lib --emit ts` writes TypeScript with the same `.js` specifiers, with the standard library as
  TypeScript too, for a package whose own tsc builds its CommonJS and ES outputs.
- `bloom_language_compiler::strip_types`: TypeScript to JavaScript by erasure only
  (`erasableSyntaxOnly`'s subset). An `enum`, a value `namespace` or a parameter property is
  an error.
- `LinearGradient(colors:startPoint:endPoint:)` / `LinearGradient(stops:startPoint:endPoint:)` are
  checked in SwiftUI's labels and order. The colours are colour tokens and the points are unit
  points (the `anchor` tokens), each written in the list. A stop is
  `Gradient.Stop(color:location:)` or `.init(color:location:)`, written as the runtime's
  `{ color, location }` (B0207, B0502). `.clear` is a colour token, the transparent colour.
- A chain whose arguments are tokens written by their Swift names (`.black.opacity(0.6)`) is a
  static chain, hoisted as a module constant, as the embedded pass hoists it.
- Kotlin: `LinearGradient` draws `Brush.linearGradient` between its points' offsets. Its colours
  are the runtime's `Colors`, each stop is a `GradientStop(color, location)`, and the points are
  `Anchor`s.
- Kotlin: a `ZStack` lays out its gradient children after its other children, at most their size,
  so an unframed gradient covers what the others size rather than filling the stack's room. This
  matches the TS renderer's absolute inset. A stack of only gradients gives each one what it is
  given. (Its code already shipped in 1.15.0, whose notes left it out.)
- `bloom patch` refuses a standard library native called at a signature the store build never calls it with (P012), such as `[Double].sorted()` in a build that sorts only `[Int]` and `[String]`, or a patched generic function at a new type. The Kotlin VM binds such natives per signature and would trap on the device. The natives it binds by hand take any signature (`abi::KOTLIN_VM_BY_HAND`).
- Keyed queries, Bloom's own on every backend (no TanStack Query): `@Query(key: […], …) var x: T =
  { signal in … }` in a view reads a server value by key into a `QueryState<T>` (`value`,
  `isLoading`, `isStale`, `updatedAt`, `isFetching`, `isRefetching`, `error`, `isPlaceholder`,
  `refetch()`), with react-query's options under Bloom's names (`enabled`, `staleTime`, `gcTime`,
  `retry: .never | .count(n) | .always`, `refetchInterval`, `refetchOnFocus`, `select`,
  `keepsPrevious`, `placeholder`). `@Query var x: T = spec` reads a shared `QuerySpec`, and
  `@PagedQuery(key:, initialPage:, nextPage:)` reads pages (`pages`, `hasMore`, `isLoadingMore`,
  `loadMore()`). `QueryCache.shared` gets, sets, updates, invalidates (by prefix, exactly, or by
  a predicate), cancels, removes, fetches and prefetches by key; `QueryCache.install(client)`
  shares the cache with an app's react-query client during a port.
- `Mutation` is an `@Observable final class`: `Mutation(key:, optimistic: { cache, x in … },
  onSuccess:, onError:, onSettled:) { x in … }`, called as `try await m(x)` or started with
  `m.start(x)`, with `isPending` and `error`; its optimistic cache edits are rolled back when it
  throws. `Mutation.make(name, optimistic:)` and `run(_:)` keep working.
- `PageOfItems` (a page with `items` and `replacingItems(_:)`) gives `Paged` `mapItems`,
  `removingItems(where:)`, `insertingFirst(_:)` and `allItems`, for optimistic edits of paged keys.
- `@Environment(\.safeAreaInsets) private var safeAreaInsets`: the device's safe-area insets as
  the standard library's `EdgeInsets` (`top`, `leading`, `bottom`, `trailing`, in points), read as
  the view is drawn and drawn again when they change, in place of
  `react-native-safe-area-context`'s `useSafeAreaInsets()` in `.bloom` code. (Its code already shipped in 1.15.0, whose notes left it out.)
- Kotlin: `FollowButton($following, { label:, followingLabel:, accessibilityLabel:, accessibilityHint:, disabled: })`,
  Bloom's `media-header` FollowButton. It's a toggle whose label slides and fades between
  "Follow" and "Following" (8 points, 180 ms). It's `subtle` and `support` at `sm` by default:
  on Android 13+ the page lens React Native's Button is drawn
  by there (untinted, as a subtle button's lens is); earlier, the tone's tint composited onto the
  card (an opaque body, not a translucent wash over what is behind); behind its accent text, and while following, the selected paint (the fill 8%
  toward black). `.style`, `.tint`, `.size` and `.loading` are its parameters. Assistive
  technology hears a switch with its label, and the hint is the click action's label.
  `.material()` and `.iconOnly()` aren't drawn on Kotlin yet.

### Changed

- An actor's state is isolated, as Swift's is.
  - Outside the actor, a stored `var` is read with `await` (`await counter.count`). The read is
    queued after the actor's calls made before it, where it used to read the field at once,
    with no `await` allowed.
  - Writing an actor's `var` from outside is B0404; only its own methods change it.
  - A `let` is still read in place (oxy-core-bloom-1's G7). (Its code already shipped in 1.15.0, whose notes left it out.)
- The standard library's `RuntimeError(message:)`, and so `fatal(_:)`, throws a JS `Error` named
  `RuntimeError` on TS (`instanceof Error`, its `message` and a stack trace), where it threw a
  plain `{ message }` object. TS code that catches what Bloom throws (a react-query `onError`,
  `normalizeApiError(e).message`) reads it as one: `throw new Error("…")` migrates to
  `throw RuntimeError(message: "…")`. Bloom reads it as before: its `message`, `==`, and
  `error.localizedDescription`.
- A type declared `Error` (`struct AppError: Error`, Swift's) is an `Error`: `fail(AppError(…))`
  and a parameter of type `Error` take it, where they reported B0201. `RuntimeError` is declared
  so.

### Fixed

- A closure that ignores two or more of its parameters (`{ _, _ in … }`, a `Mutation`'s
  `onSuccess:`) emits TypeScript that compiles: each wildcard after the first is `_1`, `_2`, …,
  where it was `(_: A, _: B) => …`, which TS refuses.
- A type's member named as a standard library function (`exp`, `log`) hides it only inside that
  type and its extensions: a free function of the same file that calls `exp(x)` imports the
  standard library's again, where it reported "cannot find `exp` in scope".
- A view's declared props (`.d.bloom.ts`) take what its importers hand it: a view slot, and a
  callback prop's result, is `Child | ReactElement` (the runtime draws an element there), and its
  props interface is `XViewProps` when the module declares an `XProps` of its own, where TS merged
  the two interfaces.
- A declared view prop callback's list parameter is `T[]` (a fresh array Bloom hands it), so a TS
  callback typed `(rows: T[]) => void` fits; results and fields stay `readonly T[]`.
- `bloom-lang-dts` writes `Name.d.ts` (re-exporting `Name.bloom`) beside a `Name.bloom` with a
  platform sibling (`Name.web.tsx`, `Name.native.ts`, …), so `./Name`, which Metro resolves per
  platform, type-checks; an app's own `Name.d.ts` is left alone.
- A view's member `func` that writes the view's state only inside a closure
  (`func save() { Task { status = "saved" } }`) stays in the view. It was hoisted to module scope
  as a handler reading nothing of its view, where the state's setter does not exist, so the write
  threw inside the task and was lost: the view never changed. (Its code already shipped in 1.15.0, whose notes left it out.)
- `if let x = self.field` (and `guard let`, a `case`) of a class instance's field binds a copy,
  as Swift's does: the TS no longer reads the field again where the binding is used, so a
  closure over the binding type-checks (TS keeps no narrowing of a property in a callback) and
  another task's write across an `await` does not change it.
- An extension's `init` is called with a defaulted parameter left out or a trailing closure
  (`QuerySpec(key: k) { signal in … }`): the call takes the `init` its labels fit, as Swift's
  does, where only one by its exact labels was found before.
- A generic `init` (or function) whose result is an expected type takes its type arguments from
  it before its closures are checked: `Box { s }` where a `Box<String?>` is expected is a
  `Box<String?>`, its closure's `String` coerced, not a `Box<String>` that fails to fit.
- A name not yet typed on the right of `==` (a closure's parameter: `p.id == id`) takes the left
  side's type, not its optional, so a later closure that types it (`(id: String)`) fits.
- `extension T: P` of a type from another file or module (a retroactive conformance) no longer
  counts as declaring `T`: the file imports `T` as it would without the extension, and a sibling's
  `T` is no second declaration (B0807).
- Metro: a wrapped worker with no `getCacheKey` of its own is keyed by its file's content, as Metro
  keys such a transformer. NativeWind's `react-native-css` transformer exports only `transform`,
  so before this fix every bundle of an app that applies NativeWind before `withBloomLanguage`
  failed with "upstream(...).getCacheKey is not a function" (Mention's `bloom build android`).
- `String(localized:count:)` and `Locale.pluralCategory` no longer throw where `Intl.PluralRules`
  is missing. React Native's Hermes ships without it unless the app adds a polyfill, and a view
  showing a plural string crashed with "undefined cannot be used as a constructor". Such an
  engine, or a locale it can't resolve, now gets i18next's own fallback (`one` for 1, else
  `other`), so the string matches what the app's i18next shows there. Each locale's rules are
  also made once instead of on every lookup.

## 1.15.0

### Added

- `.borderColor(c)` checks and compiles (the language's new modifier, in the spec tables).
- The DOM renderer draws Mention batch 1's controls as Bloom's web components draw them, with
  their paints baked from Bloom's own functions:
  - `SettingsSection` (title, description, trailing);
  - `SettingsSelect`, the trigger pill; its list is the platform's `<select>` until Bloom's menu is
    drawn on the DOM;
  - `Admonition`, each type's tint, edge and glyph, the glyphs read from Bloom's icons;
  - `Checkbox`, with description, read-only and indeterminate;
  - `Icon(.name)`, drawn from the DOM runtime's own table of Bloom's glyphs (`glyphs.ts`,
    generated from `src/icons/remix`, one export each, so a page carries only the glyphs it draws),
    never from the React components in `@oxy.so/bloom/icons`.

  Text keeps React Native's web defaults: spaces kept, long words broken, and `RawText` in
  react-native-web's face. A button's palette reads the layer one step up, as Bloom's does.
- The DOM renderer draws `Dialog` (`.presented($open)`) as Bloom's web Dialog draws its centred
  card. This was B0960, the last one in Mention batch 1's DeckAddPanel.
  - **The layer:** it is added to the end of the body, or, in a React app, to Bloom's portal root.
    It takes a rank in Bloom's overlay registry, so it paints above every surface opened before
    it, a React one included, and under every one opened after; a React surface above it holds
    Escape and Tab. The page under it is frosted and dimmed; the panel is Bloom's floating
    material, with its edge and shadow.
  - **The header:** the close button in its glass group, and a large title in Bloom's display
    face that collapses into the bar as the body scrolls, over the bar's scroll-edge scrim.
  - **The overlay stack** (`overlay.ts`, after Bloom's `modal-keyboard.ts`):
    - the page is inert and `aria-hidden`, then restored exactly;
    - the body's overflow is hidden, with the scrollbar's width kept, and the page's scroll
      offset is never written;
    - Escape is claimed by the top layer, and never taken during an IME composition;
    - Tab wraps inside the panel, and focus goes back to the opener.
  - **Dismissal:** Escape, the close button and a press on the backdrop (a button named "Dismiss
    <name>"; `.dismissOnBackdrop(false)` disables it) write the binding false. `.onDismissed`
    runs after the exit. A view that goes away with its dialog open closes the layer without it.
  - **Drawn modifiers:** `.header`, `.label`, `.frame`, `.padding`, `.dismissOnBackdrop` and
    `.onDismissed`. Its other modifiers stay B0960; `.title` on a dialog throws, naming
    `.header`.
  - **Its stylesheet** goes only to a page that draws a dialog (`needs:bl-dialog`).
    `bloom build web --renderer dom` declares and ships Bloom's display face only where the
    page's stylesheet names it.
- `bench/noreact`: a bench screen for the dialog, `AddPanel`, and `verify-dialog.mjs`, its Chrome
  gate. `parity.mjs` no longer counts a control that is hidden or has no box, nor a text that is
  `visibility: hidden`. It does count the text of a page that is inert behind a modal.
- The DOM renderer's React interop, for moving an app's web to it screen by screen. It is a
  temporary bridge and goes with the app's React shell.
  - A view's TS hooks (`let user = useAuth()`) compile to `View$hooks`, which `BloomDomHost` runs
    in its render; the view reads their result as a signal.
  - A TS component in a DOM view (`$react`) is drawn by the host through a portal, so the app's
    providers reach it. Its props are read again when what they read changes, and a Bloom view
    given to it is a DOM slot.
  - A view with TS hooks drawn by another view goes through the host too (`$hooked`), so its hooks
    run; another module's does, through `$dom(View)`. It is a React island of its own: the app's
    providers reach it, the DOM environment above it does not.
  - A `View?` given to a TS component is `null` to React, or a slot holding its node
    (`$optionalSlot`), never a raw DOM element.
  - A hook whose argument reads the view's `@State` is B0961, and so is a TS hook or a TS component
    on a page without React (`bloom build web --renderer dom`), where nothing could run it.
  - A portal's new props render that component alone, never the host, so a component whose props
    read a hook's result settles.
- The Metro adapter's per-module renderer (ADR 0004's migration):
  `withBloomLanguage(config, { dom: ['path/to/Screen.bloom'] })` draws the listed files on the DOM
  in the web bundle. Android and iOS draw them through React as before.
  - Each file still exports its views as React components, mounted through
    `@oxy.so/bloom-language/dom/react`, so its TS importers do not change. Each view's DOM function
    is exported as `View$dom`.
  - A view called from another `.bloom` module is that module's DOM function (`$dom(View)`), and
    a module built for React is an error naming it.
  - The transform fails unless the app resolves the `@oxy.so/bloom-language` release the compiler
    emits for (`languageVersion()`, the pin `bloom new` writes).
  - The DOM files are part of the transform's cache key. Without any, the key is unchanged.
- `reactExports` (compile option, with `renderer: "dom"`) is what the adapter compiles them with.
- The DOM renderer draws GroupedSection, Switch, Button and `.glass()`/`.blur()` as Bloom's web
  components draw them. The stylesheet bakes Bloom's own paints per surface depth: the surface
  ladder and its material, baked in the flow as Bloom bakes it; the button palettes and geometry;
  and the switch's paints. Colours are in `light-dark()`, and the DOM build leaves out parts a page
  cannot reach. `bench/noreact/parity.mjs` holds a screen to the React path in Chrome, in light and
  dark. On ADR 0004's bench screen it finds no difference at ±1px and ±6 per channel.
- The DOM renderer draws a TS component with text children (`Text(style: …) { String(localized:
  …) }`): the text is the slot's string prop, read with the other props, so a change draws it
  again. This was B0960. Mention batch 1's VideoFeedTabs now compiles for the DOM (15 of 16 files).
- `Glyph`, an icon of Bloom's set as a value: `struct NoteTip { let icon: Glyph }`, filled with the
  icon's name (`NoteTip(icon: .teamLine)`) and drawn with `Icon(tip.icon)`. Each name is its glyph
  component, imported one per file, so an app carries only the glyphs it names; a name outside
  the set is B0502. It replaces a stored `React.ComponentType` drawn as an icon.
- `.scrollTargetBehavior(.paging)` and `.scrollPosition(id:)` on `VirtualList`. A typed object's
  field may be a `binding` (`id: $current`): anything else there is B0201, as for a node's
  binding argument. `.scrollPosition`'s holds an optional id, as SwiftUI's: a binding of a
  `String` is B0201 (the list has none until a row settles).
- `backend::native_tree(source, filename, options)`, for the native backends and the Bloom IR.
  - It is the checked program in two trees whose expressions share their ids. `file` keeps
    each type's members in its body, for a backend that emits a type with them. `lowered` is
    the checker's tree, with the members lowered to functions.
  - A test checks over every emit fixture that each member expression is the checker's.
  - It replaces a backend's own re-lowering (`lower_wrappers`).
- `CheckResult.ui_forms` records each BloomUI SwiftUI form the lowering rewrote before checking:
  `List`, `ForEach`, `Label`, `Toggle`, `Button`, a stack's `spacing:`, an icon member such as
  `.heart`, and `.lineLimit` / `.refreshable`. Each is keyed by its id in the tree as written,
  with its glyph, its renamed modifier or its added state.
  - A native backend draws the form itself from `native_tree`'s `file`, and the form's
    arguments and closures are typed in the result. (Its code already shipped in 1.14.0, whose notes left it out.)
- Swift's failable `URL(string:)` in the standard library: the URL, or `none` where the text is
  not an absolute one, where JS's `new URL(s)` throws. `URL(job.url).pathname` is
  `URL(string: job.url)?.path ?? ""`.
- `@Environment(\.openURL) private var openURL` (SwiftUI's `OpenURLAction`) is a
  `(URL) -> Void` that opens a link with the system: `openURL(url)` in place of React Native's
  `Linking.openURL`. It needs no hook and is the same function in every render.
  `openURL(url) { accepted in … }` (SwiftUI's `callAsFunction(_:completion:)`) is told whether
  the system opened it: `false` when nothing could, an error path's cue.

### Changed

- Actors on TS are serialised and re-entrant at `await`, as Swift's are and as Kotlin's now
  are (the owner's ruling). An actor's calls start one at a time in call order, and an `async`
  method no longer holds the actor across an `await`: a call made meanwhile runs while it
  waits.
  - Five concurrent `refresh()` calls refresh five times on every backend. Swift's idiom of a
    stored in-flight `Task` that later callers await refreshes once.
  - A call back into the actor during an `await` no longer deadlocks.
  - `test/actor-reentrancy.test.ts` holds the conformance traces (`ActorReentrancy.bloom`)
    that the Kotlin and Swift backends compare against.
- `--renderer dom` output imports its runtime from `@oxy.so/bloom-language/dom` and Bloom's glyphs
  from `@oxy.so/bloom-language/dom/glyphs`, not from a copy in the package's `.bloom/dom/`. The
  compiler embeds the same files, read from the language's source when it is built, and
  `bloom build web --renderer dom` bundles that copy, so a standalone build needs no install and
  draws with the runtime of the compiler that emitted it. An app that bundles the modules itself
  resolves the published package, pinned to the compiler's release.
- The standard library's view-free modules reach no React, React Native or Expo module, so a
  library that draws no view (`@oxy.so/core`) runs on plain Node. Those modules are Core, Math,
  Time, URL, JSON, HTTP, Concurrency, Regex, Logger and Localization's strings.
  - `runtime.ts` is pure.
  - The locale read a view re-draws on (`useLocalization()`) moves to `LocalizationHook.bloom`
    and `locale-hook.ts`.
  - The stores' native modules move to `stores.ts`, which only `Storage.bloom` imports.
  - A test follows the view-free modules' imports to the end.
- A declaration's name or an argument's label (`let href: String`, `(log: …)`) no longer
  imports another standard library file's function of that name. `URL.bloom` imported
  `Navigation`'s `href`, and with it the router. A struct field named `exp` imported Math's
  `exp`.
- A type's own member named as a standard library function (a field `exp`, an actor's `log`)
  is `self.exp` in its methods: the file no longer imports `Math.bloom` for it. (Its code already shipped in 1.14.0, whose notes left it out.)

### Fixed

- A video bundled with the app plays in a release `bloom build android`: React Native names it
  in `res/raw` (`assets_videos_intro`, no scheme), which Bloom's player now opens as the APK's
  resource instead of a file of that name.
- `useVideoPlayer` (the `expo-video` shim) under Strict Mode: the player React's effect replay
  released is replaced by a new one for the same source, so the video shown can play.
- After a fatal playback error the player keeps reporting `error`, not `idle`.
- An enum declared `Comparable` is ordered by its cases in the module's other files too:
  `sorted()`, `min()`, `max()` and `<` of it there reported "`Priority` is not `Comparable`". The
  module's interface names the conformance, so dropping it rechecks the files that sort it, and a
  same-named private enum of another file never lends its cases.
- `(a..<b).isEmpty` of a `Comparable` enum's cases is by their order, not by their values' JS
  order.
- `async let` takes a TS call's promise (`async let rooms = roomsService.getRooms()`), awaited
  with `try await (rooms, pinned)` as JS's `Promise.all`, since a TS promise may reject. It is
  allowed in a closure, which it makes async as an `await` does (a react-query
  `queryFn: { … }`). It used to report B0215 for both, the form `Promise.all` migrates to
  (lang-mention-25's repro). (Its code already shipped in 1.14.0, whose notes left it out.)
- A `Binding(get:set:)` setter's untyped parameter takes the getter's type, or the type of the
  binding the call is passed as, the way Swift infers it: `Binding(get: "\(days)", set: { value
  in value.trimmed() … })` no longer reports B0209 (`_` has no method `trimmed`). A getter that
  needs a type to be read (`none`, `.anyone`, a literal such as `"anyone"`) still takes it from
  the setter (lang-mention-25's repro).
- `Button(title) { action }` with a title that is a value, not a literal (a name, a field, a
  ternary or `??` of them), takes the trailing closure as its action, as SwiftUI's
  `Button(_:action:)` does; it was read as the button's content (B0201, "expected `View?`"). A node
  first (`Button(Text(t)) { … }`) keeps Bloom's form.
- `a ?? (s == "GET")` and `a ?? (b && c)`, with `a: Bool?`, are a `Bool`, as Swift's `T? ?? T`
  is. A parenthesised right side was read as the optional it was checked against, so a function
  returning `Bool` reported B0201 (oxy-core-bloom-1's G8).
- `if let x = b.known` and `guard let x = b.known`, where `known` is a computed property (an
  extension's `var`), bind its value once: `const $t = Box$known(b)`. The emit used to call the
  getter again at each use of `x`, which ran it more than once, and tsc strict refused the call
  (TS narrows no call's result). The same holds for a conditional binding's later clause, a
  protocol cast's subject and a value compared field by field (oxy-core-bloom-1's G5).
- A `String(localized:)` inside a string interpolation (`"\(String(localized: "common.remove")) \(name)"`)
  is lowered and checked against the catalogs like one outside it. Before this fix it failed with B0202
  (`String` not in scope).
- A field of a TS call's inferred result (`let clock = useClock()`, a hook returning an object literal) is TS's to write, as a TS-declared value's is: `clock.time += 5` no longer fails with B0403 "immutable". A prop stays its parent's, whatever its type.
- On Kotlin, `Int` overflow traps as Swift's does: `+`, `-`, `*`, their compound assignments and unary `-` are `Math.addExact` and its kin, and `&+`, `&-`, `&*` still wrap.
- On Kotlin, a trap passes every `catch` and `try?`: a failed `!`, an index out of range, overflow, a failed cast, the JVM's own errors, and a coroutine's cancellation, which a `catch` used to swallow. What `throw` raised and an extern's platform failure are caught as before.

## 1.14.0

### Added

- Keyed islands, fed off React's commit (ADR 0003, M1): a `BloomIsland` with an `islandKey`
  draws that key's one shared composition, and the `BloomIslands` TurboModule sets its data
  (`setProps(key, json)`) and theme (`setTheme(key, preset, scheme, colors)`) directly, whether
  or not a host is mounted yet. `colors` is the host's resolved theme as JSON (`useColorTokens()`,
  with the avatar tints and `backing`, the surface the island sits on), drawn over the preset's
  own colours; an unkeyed host takes it as `themeColors`. The composition lives in the host
  attached last and goes back to the one before when it leaves, so an island mounted early out
  of sight (at the root, before the data) is drawn at once by the screen that shows it, with its
  rows and scroll position kept. A keyed island's intents are the device event
  `BloomIslandEvent` (`{ key, name, payload }`). An island without a key is unchanged.
- The islands' material draws through bloom-lens's lens engine. When the app links
  `@oxy.so/bloom-lens`, `:bloom-islands` depends on its engine project
  (`:oxy.so-bloom-lens-engine`) instead of the engine's sources the native backend writes, so the
  engine is in the app once. A bloom-lens older than its engine project is an error that says to
  update it.
- A keyed island no host shows (its screen popped, or under the one pushed over it) is parked;
  past four parked, the longest parked gives up its composition and keeps its props, so a host
  attached later composes it again. A screen's island per key (`post:<id>`) no longer keeps every
  composition it drew.
- `BloomIslands.prepare(key, island)` composes a keyed island ahead of its host (a screen about
  to be pushed), in an invisible layer of the activity's window, so the host that attaches next
  draws it at once, laid out. At most two are prepared (the oldest is released), and one no host
  adopts within five seconds is released; its props stay. iOS has it as a no-op for now.
- A keyed island whose last host React Native destroys (its screen popped) releases its
  composition at once and keeps its props, as React Native frees a popped screen's views; a host
  only hidden (a screen under the one pushed over it) parks it as before.
- The Kotlin backend covers the language's last four constructs, as Swift runs them:
  - a struct's `mutating func`, computed `set` and observed `var` (`willSet`/`didSet`) run as the checker's lowered functions (`Counter$bump(inout self, …)`, `Gauge$set$level`), the receiver's copy written back to its place; a class's observed field has a store of its own, so its `init` and its observers' own writes bypass the observers;
  - subscripts (`grid[r, c]`, `+=` through one, several told apart by their labels): a struct's on a copy written back, a class's in place;
  - `fallthrough`: the next arm's body runs after the arm's, its pattern untested;
  - associated types: `associatedtype Item` is the interface's type parameter, a conformer gives it (`Container<Long>`), and `C.Item` of a `C: Container` is the function's own type parameter.
- Property wrappers on Kotlin: the parser's tree is lowered as the checker lowers it (`backend::lower_wrappers`), so `_level` and the computed `level` are emitted.
- Kotlin collections: `[Int]()`/`Set<T>()`, a list literal where a `Set` goes, `Set`'s mutating members in place (`MutableSet`), a dictionary's and a set's sequence methods (`d.filter { $0.value > 1 }` gives a dictionary back), `{ k, v in }` over a dictionary's elements, `reduce(into:)`, `contains(where:)`/`allSatisfy`, and a `[K: V]` element write.
- `crates/native/scripts/jvm-programs.sh` runs the TypeScript tests' own programs (`test/packages/format-app/Sources/App/{Observers,PropertyWrappers,Mutating,Setters,Subscripts,AssociatedTypes,Collections,Dictionaries}.bloom`) on the JVM against those tests' values, plus a `fallthrough` program.
- The Kotlin backend leaves no golden with a kotlinc error (139 goldens, `compile-goldens.sh`) and reports no construct uncovered in them but the screen's chrome off the island target. On the island target the screen's chrome (`.title`, `.header`, `.toolbar`) is the host's, so it is ignored; elsewhere it is reported until the fully native host (ADR 0004). `ErrorBoundary` draws its content but cannot catch (Compose has none); docs/native-runtime-api.mdx has both.
- Kotlin keys a `[Double: V]` as Swift's `Double` does (`-0.0` is `0.0`, each `NaN` its own key), the runtime's `DoubleKeyMap`, as the TypeScript backend's `KeyedMap`; a `Double` in a string reads as the TypeScript backend writes it (`20`, not `20.0`).
- CI compiles every Kotlin golden with kotlinc and runs the JVM programs on the `android` job's default variant, with its Gradle, SDK and dependency cache (`.github/actions/android-native-check`); any kotlinc error fails it.
- Kotlin's `async let` is concurrent and structured: the rest of the block runs in a `coroutineScope`, each `async let` a child started at once and awaited where it is read; `await (a, b)` awaits them together.
- The standard library's Concurrency and HTTP on Kotlin: `ConcurrencyExterns.kt` (`TaskSignal`, `TaskHandle<T>`, `Pending<T>`, `Channel<T>`, `spawn`, `awaitAll`, an actor's serial dispatcher, reentrant at a suspension as Swift's) and `HttpExterns.kt` (over `HttpURLConnection`, from #1153), written into a project that compiles HTTP. `catch let e as HTTPError` tests the error with the type's `cast`.
- The Kotlin backend follows the compiler's latest language:
  - `#if os(…)` and `#if DEBUG` are read for Android (the build's `Options.platform`), the parser's tree the backend emits included, so `#if os(Android)` keeps its branch;
  - Swift's spellings of the built-ins (`components(separatedBy:)`, `replacingOccurrences(of:with:)`, `hasPrefix`, `first(where:)`, `firstIndex(of:)`, `element(at:)`) are the runtime's members;
  - `Double.nan`, `Double.infinity`, `isNaN`, `isFinite`, `isInfinite`, `Int(exactly:)` and `await Task.yield()`;
  - `rounded()`, `floor()`, `ceil()` and `truncated()` give a `Double`, and a string's slices (`s[a..<b]`, `s[a...]`, `s[..<b]`) are in characters, as on TypeScript;
  - `@Environment(\.locale)`, the app's preferred locale as the standard library's `Locale`;
  - generic views (`struct TitledList<T: Titled>: View`), a view's own view function drawn with a modifier, `VirtualList(people, renderRow)`, and `extension ClosedRange`/`extension Range`.
- The JVM programs run core19's `ActorReentrancy.bloom` with the standard library's Concurrency: actors are serialised and re-entrant at `await` on Kotlin, with the TypeScript test's traces.
- The Kotlin backend, `bloom-native emit --target kotlin-compose` (crate `crates/native`, not in
  the npm package; ADR 0003): a checked `.bloom` package as Kotlin and Jetpack Compose, with no
  JavaScript, and the Gradle project around it. It reads the same checked program the
  TypeScript emitter does (`bloom_lang::backend`: the tree and the checker's tables by
  expression id). Structs are data classes with value-semantic writes
  (`posts[i].likes += 1` rebuilds the list), enums are enum classes or sealed interfaces,
  protocols are interfaces with their implementations as `override` members, extensions'
  members live in their type's class, generic functions keep their bounds, `@Observable`
  classes hold snapshot state per field, and actors run on a serial dispatcher. Golden tests per
  construct, over the TypeScript emitter's own 2.0 fixtures, record what is not covered yet;
  `crates/native/scripts/compile-goldens.sh` compiles every golden with kotlinc.
- `VirtualList`'s slots on Kotlin: `.headerContent(v)` and `.footerContent(v)` are the lazy
  list's first and last items, `.emptyState(v)` stands in for no rows, and
  `.onEndReached(action, threshold)` runs within `threshold` viewports of the end, once per
  length of the list (FlashList's `ListHeaderComponent`, `ListFooterComponent`,
  `ListEmptyComponent` and `onEndReached`). An island's screen header (a post, a profile) is the
  list's header slot.
- `.alignSelf(…)` on Kotlin: a child's own cross alignment in its stack; in a row `.stretch` makes
  it as tall as its siblings make the row (React Native's `alignSelf: 'stretch'`), so a thread's
  line runs down the avatar's column to the row's bottom. The runtime has the thread glyphs
  `cornerDownRight`, `global` and `lock`.
- A view's call that skips a defaulted prop passes the props after it by name on Kotlin
  (`FeedRow(post:, onIntent:)` past `thread`), where it passed them by position.
- `VirtualList(people) { person in … }` and `VirtualList(people.enumerated()) { i, person in … }`
  on Kotlin: Swift's trailing row is handed the runtime's row, its item (and index) bound to the
  closure's names.
- The Kotlin runtime's images decode to cover their view and no larger (`inSampleSize`, then the
  decoder's own scaling), into a memory cache of at most 24 MB (it was up to 96 MB, beside React
  Native's own caches) that gives way on `onTrimMemory`.
- The Kotlin runtime's video buffers ten seconds ahead and plays from one, as an app's React
  Native players are set to (Media3's default is fifty seconds, held in the Java heap).
- Main's core17 to core18e on Kotlin: Swift's condition lists and `if case`/`guard case`/`while
  case` (one nested `if` per clause, each clause's bindings in scope for the next), `repeat …
  while`, `for case let` and `for … where`, nested functions, a class's `willSet`/`didSet` and
  computed `set`, operator functions (`T__add`, `T__neg`, `+=` through an `inout`), `Comparable`
  (a type's `<`, a tuple's lexicographic order, `sorted()`/`min()`/`max()` through it), free
  functions overloaded by their labels, statics read and written from a static member and
  through `Self`, `case let k where …`, range patterns, and a guarded catch-all. A struct's
  observers and computed `set`, subscripts, `fallthrough` and `associatedtype` are reported as
  uncovered.
- The standard library on Kotlin: `Character`'s properties (`isOne`) and `localize`'s
  `defaultValue`.
- The Kotlin runtime's images are cut at their box: a `cover` image drew past it (a Profile
  banner over the summary under it).
- `.surfaceFill` on Kotlin: the fill of the surface a view sits on, which an island's host hands
  it, else the page's background (generated with the theme).
- The native runtime's material draws real glass (ADR 0003, M3b-2). `.glass()` is bloom-lens's
  lens where the device has the engine (Android 13+): in the page it is drawn in its place against
  the surface it sits on, one shared still per look at rest and the live lens under the jelly
  while pressed, exactly as Bloom's React Native lens base draws a control in a scroll; in a
  `FloatingRegion`, and for `.blur()`, the window draws it over its backdrop (`GlassBackdrop`)
  with the view's content drawn after it, so the page it samples never holds the glass. Below
  Android 13, and dimmed, it stays the tint rendition.
- An island draws in its host's resolved theme: the generated `BloomPalette.with(colors)` and
  `BloomThemeProvider(colors:)` take React Native's `useColorTokens()` over the preset's colours,
  with the avatar tints and `backing` (the surface the island sits on) beside them.
- `Avatar(url, { name:, initials: })` draws Bloom's initials disc when there is no picture
  (`getInitial`, `avatarTintForName`, `avatarInitialsType`).
- A `VStack` in an `HStack` with a full-width child is as wide as its content (React Native's
  column in a row), and `dict[key] = value` on a local dictionary writes a map, not a list.
- The native runtime lays out on React Native's pixel grid: each Bloom stack, padding and frame
  carries what Yoga keeps unrounded and rounds every edge where Yoga rounds it (half up, from the
  unrounded absolute position), so a view lands on the same pixels as on React Native (Mention's
  composer capsule: 32..1048 × 341..487 on both). `VStack` is its own flex column for it.
- Bloom's `Tabs` and `TabItem` (the underline style: the 1 dp baseline in the hairline of the
  surface, the chosen tab's 2 dp underline sliding in 200 ms, the labels in `primary-text` and
  the text colour).
- `.onPress` records the pressed view's window bounds (`PressAnchor`), which an island hands its
  host with the intent.
- `Video` on media3 (the version expo-video ships, with HLS): `VideoPlayer(url:)` (`isMuted`,
  `loops`, `play()`/`pause()`), `Video(player:)` with its poster until the first frame, and
  `Video(url:, poster:)` with `.muted()`, `.loops()` and `.autoplay()` (plays while half of it
  is on screen). Decoders come from a pool of three, lent only while a view plays.
- Swift's compile-time conditionals: `#if DEBUG`, `#if os(web)`, `#if os(iOS)`, `#if os(Android)`,
  `#elseif`, `#else` and `#endif`, with `!`, `&&`, `||` and parentheses (spec section 2).
  - They go around imports, items, members, statements, a builder's children and a chain's
    modifiers.
  - A build keeps the branch its conditions select. An import in a dropped branch is never
    read, and a branch makes no scope.
  - The platform is Metro's bundle platform, Jest's `haste.defaultPlatform` or
    `bloomc build --platform`. `DEBUG` is Metro's `dev`, or true in a Jest run unless the
    transformer says `debug: false`. Both are in each adapter's cache key.
  - `bloom check` and the editor check a file once per platform it tests, and both ways for
    `DEBUG`, reporting each finding once.
  - B0111 reports a malformed conditional; `os(ios)` warns, with `os(iOS)` as the fix-it. B0112
    reports an `os(…)` test in a compile that names no platform.
  - The formatter keeps every branch, and imports inside a conditional keep their order.
  - The TextMate, tree-sitter, highlight.js and Prism grammars highlight each directive.
- The DOM renderer (ADR 0004, the web without React): `bloom build web --renderer dom [--view Module/View]`
  and `Options.renderer` (`renderer: "dom"` in the addon's options). A view compiles to a function
  called once over signals, its state reads bound where the body places them, `if`/`switch` as
  keyed branches and `for` as a keyed list; everything else is the TypeScript backend's output. The
  runtime (signals, branches, lists, the first BloomUI nodes and modifiers, the theme's stylesheet
  and `BloomDomHost`, the React interop host) is the compiler's, written to `.bloom/dom/`. What it
  does not draw yet is B0960; what needs React is B0961. On ADR 0004's bench screen (CPU ×4), the
  page's JS is 10.9 KiB against the React path's 2,829 KiB, ready in 73 ms against 1,062, INP 32 ms
  against 152.
- A module that chains a feature family's modifier imports that family for its effect:
  `.animation`, `.transition`, `.scale`, `.offset` and the other motion modifiers bring
  `import "@oxy.so/bloom-language/motion";`, `.alert`, `.dialog`, `.popover` and
  `.fullScreenCover` bring `/overlays`, and `.confirmationDialog` brings `/confirmation-dialog`
  (`MODIFIER_FAMILIES`, from `spec/language.json`'s `modifierFamilies`). A module with none of
  them imports none. A gate checks every emitted fixture: each table modifier it chains has its
  family's import.
- The motion values (`opacity`, `scale`, `move`, `animate`, `useMotionValue`, …) come from
  `@oxy.so/bloom-language/motion`.
- The Kotlin backend's runtime has the standard library's `Math` externs (`sqrt`, `pow`, `cbrt`,
  `exp`, `log`, the trigonometry, `PI`, …) under their Bloom names, with `StrictMath` (fdlibm), so a
  package importing `Bloom.Math` compiles through `--std Math` and computes JavaScript's doubles;
  the number formatters go through ICU. `Map()` / `Map(entries)` and Swift's `ClosedRange`
  `lowerBound` / `upperBound` are in the runtime, and `rounded()` is exact where `floor(x + 0.5)`
  was not. Bloom's colour engine written in Bloom (`packages/bloom-theme-engine`, private) is
  their first user: it compiles to TypeScript and to Kotlin and is held to the TypeScript engine's
  goldens on both.
- The native runtime ships the colour engine (its Kotlin as this backend emits it from
  `packages/bloom-theme-engine`, with the standard library's `Math` and `Core` it calls;
  `scripts/emit-runtime.sh` writes it, and `tests/theme_engine.rs` fails while it is stale):
  `BloomThemeProvider(seed:, secondarySeed:, tertiarySeed:)` resolves a seed's palette on the
  device with the code the TypeScript goldens hold (`seedPaletteColors`). The runtime's own
  `replacing` and `sorted(by:)`, which collided with `Core`'s, are gone.

### Changed

- A `.bloom` module imports each language value from the entry that exports it (`toElement`,
  `view`, `VStack` from `@oxy.so/bloom-language/core`, `Command` from `/command`), never the root,
  which re-exports every family: on native, where nothing is tree-shaken, a view no longer
  carries the chrome families it never draws. A written `import { … } from
  "@oxy.so/bloom-language"` is emitted the same way; its types stay the root's (erased).
- The TS reader resolves a package's `exports` subpath by its conditions in order, the first whose
  file is there (a repository package's `types` may be unbuilt, its source is there).
- The string helpers (`characterCount`, `KeyedMap`, …) come from `@oxy.so/bloom-language/text` in
  every file, and the standard library's `text.ts` re-exports it: an app carries one copy of the
  break table, where a package carried the standard library's beside the language's.

### Fixed

- An island (`BloomIsland`) composes once it is attached: Fabric may create and measure it
  off-window (a screen mounted early), where Compose has no window recomposer and threw
  `Cannot locate windowRecomposer` (found with Mention's feed island on the Pixel 8a).
- An island draws in the app's theme: `themePreset` (an `AppColorName`) and `themeScheme`
  (`light`, `dark`, or the system's), Bloom's default preset when none is given.
- A value typed by a TS alias of a component type (`type NameComponent =
  React.ComponentType<NameProps>`, a prop `let NameComponent: NameComponent`) is drawn where it is
  called (`$jsx(NameComponent, …)`), as a value typed `ComponentType` itself is, where it was called
  as a function: a `memo(…)` or `forwardRef(…)` component is not callable ("is not a function"), and
  a function component's hooks ran in its caller.
- A parenthesized view where TS takes an element (`control: (Text("…"))`, what `bloom migrate`
  writes for TS's `control: (<Switch …/>)`) crosses as an element (`toElement`) as an unparenthesized
  one does, where React got a raw node ("Objects are not valid as a React child"). (Its code already shipped in 1.13.0, whose notes left it out.)
- An `@State` whose first value is a record literal (`@State private var draft = { title: "" }`)
  emits its lazy initializer as `() => ({ … })`, where `() => { … }` was a block and the module did
  not parse.

## 1.13.0

### Breaking

- `x.rounded()`, `x.floor()`, `x.ceil()` and `x.truncated()` are `Double`s, as Swift's are
  (they were `Int`s); the emitted JS is unchanged (`Math.round` and the rest). Where an `Int` is
  needed it is B0201, whose fix-it writes `Int(x.rounded())`.

### Added

- A class's stored property written without a type takes its default's type, whatever the default
  (`var items = seed()`, `var title = "a".uppercased()`), as a struct's does; it was B0101 unless
  the default was a literal or an initializer.
- A string is sliced by a range of character offsets: `s[1..<3]`, `s[2...]`, `s[..<n]`, `s[...n]`
  (Bloom's `Int` offsets where Swift takes `String.Index`, counted in characters as `count` is).
  `s.slice(a, b)` is deprecated for `s[a..<b]` (B0951, with the fix-it), and `s.match(re)` for
  `firstMatch(of:)` / `matches(of:)` with a `Regex`.
- Swift's `Double` classification in every file, a package's or not: `Double.nan` and
  `Double.infinity` (JS's `NaN`, `Infinity`), the properties `isNaN`, `isFinite` and `isInfinite`,
  and `Int(exactly: x)` (`x` when it is a whole number, else `none`, JS's `Number.isInteger`).
  `Double(s)` is a string's number or `none`, so JS's `Number(s)` is `Double(s) ?? .nan`.
- `await Task.yield()` (Swift's): lets other work run first, one microtask's deferral on the web.
- `@Environment(\.locale) private var locale` (SwiftUI's): the `Locale` the view is drawn in, the
  nearest `BloomProvider`'s or `LocaleProvider`'s `locale`, else the device's; `locale.identifier`
  is its BCP 47 tag (`es-ES`). The view draws again when it changes. (Its code already shipped in 1.12.0, whose notes left it out.)
- `@jsNull`, beside `@jsOptions`: a TS contract of `T | null` keeps its `null`. On an exported
  function (`@jsNull public func nextRun() -> Date?`) each `none` it returns is `null`, declared
  `Date | null`; on a struct field (`@jsNull let startsAt: Date?`) a `none` is written `null`,
  declared `startsAt: Date | null`. In Bloom the type stays `T?`; native backends ignore it.

### Fixed

- `bloom build android` and `bloom build android --with-expo` share `.bloom/build/android/`
  and now each takes it over from the other: the Expo build prebuilds again after Bloom's
  wrote its project there (it built Bloom's project, without Expo's modules), and Bloom's
  removes Expo's prebuilt project first (its `MainActivity` and `MainApplication`, which
  import Expo, failed the build).
- A `BLOOM_LINK` pack's path no longer reaches `Package.resolved` as a version, and
  `pack:local` removes its staging copy of the addon and the JS after every pack.
- `permissions: [.photos]` also asks for `READ_EXTERNAL_STORAGE` up to Android 12 (API 32),
  where the media permissions do not exist.
- `native: .island("ios")` (or any argument to `.island`) is an error, not an island on
  Android.
- A release build's network warm-up goes over HTTPS: release builds refuse cleartext before
  the socket opens, so the warm-up did nothing.
- A deprecated JS conversion in an optional chain gets a fix-it too: `b?.s.toInt()` is
  `(b?.s).flatMap { Int($0) }`, `b?.n.toFloat()` is `(b?.n).map { Double($0) }` and
  `s?.toInt()` is `s.flatMap { Int($0) }`.
- A local named as another file's export (`let total` beside a sibling's `func total`) no longer
  imports that export into the emitted module, where it was unused and could collide.
- An extensionless import through the `paths` map (`@/components/AccountBadge`) of a `.bloom`
  module, with no TS module there but the module's own declarations (`.d.bloom.ts`), reads the
  `.bloom` module, as a build does: it was a foreign (unchecked) import with TS imports allowed,
  so `bloom migrate`'s check passed a call the build then rejected.
- TS's `ComposedView` (from `@oxy.so/bloom-language`, what a `view()` factory returns) is read as a
  view, where it was the `ViewModifiers` interface it is spelled with: a `(props: P) =>
  ComposedView` slot takes a view function, and a `ComposedView` result is a view. A Bloom view
  given for such a slot (`drawName(Name, …)`) fits it: its factory takes the props object.
- A closure typed by a TS interface's member (`Foreign<"NonNullable<SettingsProps['onUpdated']>">`,
  `P['k']` of an interface in scope or imported as a type) takes its parameters' types from that
  member's function type, where they were unknown (`_` has no member `id`).
- More fixes for Devin's findings on the older language PRs:
  - A keyed `switch` (`prefs[key]`, `{ [key]: value }`) keeps each arm's own lowering where an arm
    packs a value into an existential (`featured: post` for an `any Titled` field), or where the
    key is read through a computed property: one keyed value carried the last arm's packing.
  - Adding an overload beside a declaration changes the interface its importers see, so an
    incremental build rechecks them (a cached importer kept importing the unmangled name).
  - A persisted `@Model`'s first insert or delete of a launch reads the stored index first, where
    it replaced it with its own ids; a `@Source`'s pages are listed in the model's index too.
  - A `secure` storage secret removed and set again at once keeps its new value, where the
    keystore's pending delete erased it.
- Fixes for Devin's findings on the older language PRs (#1005–#1084), each verified by the review lane:
  - `for i in 0...i` reads the outer `i` before the loop, where it never ended, and `Array(i..<5)`
    no longer maps through a shadowed `i`.
  - Two optional `Int`/`Double`/`Bool`/`String` values are equal when both are `none`, TS's `null`
    or Bloom's `undefined`.
  - `break` in a `switch` that gives a value is B0219, where the value was `undefined`.
  - A `do` whose catches are typed only (`catch let e as HTTPError`) leaves the other errors to its
    function, which must throw (B0224), where they were rethrown unchecked.
  - `throws` is part of a function type inside a generic (`Box<() throws -> Int>` is not
    `Box<() -> Int>`), and a throwing function given by any expression (`map(h.parse)`,
    `map((parse))`) makes the call throwing.
  - A generic struct constraint holds by its arguments (`Box<Int>` does not satisfy
    `T: Box<String>`).
  - A local type that shadows an imported one never borrows the import's codec.
  - A hook given to a call in an optional chain (`title?.contains(useTerm())`) is conditional, and
    an array method's function value that is not a path (`xs.filter(make())`) is evaluated once,
    not once per element.
  - A generic view's helper that reads its witness (`item.title` of a `T: Titled`) stays in the
    view, where a module-level copy read an undeclared `$w_T_Titled`.
- A `Screen` (or `Layout`) built as a value in its file (`Suspense(fallback: Loading())`) is
  mounted as an element (`Embed($jsx(Loading, {}))`), never called: a screen is a React component
  whose hooks are the router's, and a static node built from it was hoisted to module scope,
  where its hooks ran as the module loaded ("Invalid hook call"). It is bound to its name, and
  still its file's default export.
- A modifier of children (`.toolbar(a, b)`, `.toolbarLeading(a, b)`) checks each argument, the
  second and later ones too: they were left unchecked and emitted `undefined` for their callees.
- The standard library's native store modules (expo-sqlite, expo-secure-store, expo-file-system)
  are required from a platform file of their own, `native-storage.ts`, whose web version
  (`native-storage.web.ts`) requires none: a web bundle no longer carries them (71 KB of
  Mention's web `__common`). Behaviour is unchanged: the web never used them.
- A view's generic member function (`func pick<T: Equatable>(…)`) declares its constraints'
  witnesses, as a module function does: its body read an undeclared `$w_T_Equatable` while each
  call passed one (`ReferenceError` at the draw). (Its code already shipped in 1.12.0, whose notes left it out.)
- A `.bloom` module with a Reanimated worklet (`useDerivedValue { … }`, `useAnimatedStyle { … }`)
  builds in development under Jest and Metro: the worklets plugin reads the file it transforms,
  and the adapters' host name (`<file>.bloom.ts`) is not on disk (ENOENT). While a `.bloom`
  module is transformed, its host name now reads as its compiled code.

## 1.12.0

### Compatibility

- `bloom build android --with-expo` (and iOS's Expo build) takes `App(id:)` as the package and
  bundle id, as `bloom build android` does. It used `so.bloom.<name>`, so an app with an id had
  two builds that were two different apps. An app that declares `App(id:)` and already shipped a
  `--with-expo` build under `so.bloom.<name>` changes id with this release: remove `App(id:)`, or
  set it to `so.bloom.<name>`, to keep updating the app it shipped.

### Breaking

- An awaited TS promise whose rejection would be dropped is B0223, with `try ` as its fix:
  `await save()` on a line of its own, `task { await save() }`, or `let n: Int = await count()`.
  It compiled to a `Result` that nothing read, so a rejection was silently lost. Write
  `try await` (Swift's form, which throws the rejection), `try? await` (now `T?`, where it was a
  `Result?`), or read the `Result` where it is asked for (`match await f()`, `let r = await f()`).
- A VirtualList's row in Swift's forms: a Bloom function of the item given by name
  (`VirtualList(people, renderRow)`, as `List(people, rowContent:)`) is called with the item,
  where it was handed FlashList's `{ item, index }`; a trailing row may take the item and its
  index (`VirtualList(people) { person, index in … }`).

### Added

- The language server renames and finds a field or an enum case of an exported type across the
  package's files (a function or a field of another type with the same name is left alone), and
  analyses the files it reads in parallel: on Mention, a view's references in 12 files take 430 ms
  cold (721 ms before).
- The migration mode in a build (ADR 0002 section 4), for an app part-way through its port: `withBloomLanguage(config, { allowTsImports: true })` passes it to Metro, `@oxy.so/bloom-language-compiler/jest` takes `{ allowTsImports: true }`, and `bloom-lang-dts --allow-ts-imports` writes the declarations. In an app with a `Package.bloom`, a `.bloom` module may then import TS modules by path, as `bloom migrate --allow-ts-imports` checks its output, where it was B0806. Off by default; Metro's and Jest's cache keys carry it, so a transform cached in one mode is never read in the other.
- A struct's stored property written without a type takes its default's type whatever the
  default is (`var title = "untitled".uppercased()`, `var size = base() + 2`), as Swift infers it,
  in the module and for its importers.
- A range's bounds may be any `Comparable` type: a struct with its own `static func <` (or a
  `T: Comparable`), whose `contains` compares through it. `extension Range { … }` and
  `extension ClosedRange { … }` add members over the range's `Bound` (Swift's), called on a range
  as its own.
- The Swift spellings of the standard library's string and array members (`hasPrefix`,
  `components(separatedBy:)`, `first(where:)`, `firstIndex(of:)`, `contains(where:)`,
  `allSatisfy`, `element(at:)`, …) are the compiler's own members, emitted as directly as the JS
  ones (no standard library call), and `xs.contains { … }` takes a predicate. `bloom fmt
  --fix-only` applies the deprecation fix-its and keeps the file's layout.

### Changed

- Diagnostics, hovers, generated bindings and the spec spell the floating-point type `Double`, as
  the language and Swift do (`expected \`Int\`, found \`Double\``). `Float` is still accepted as
  the same type.

### Deprecated

- The standard library's JS-named members are deprecated for their Swift spellings (B0951, with
  the Swift spelling as the fix-it; an error in the next major): `startsWith` → `hasPrefix`,
  `endsWith` → `hasSuffix`, `split(sep)` → `components(separatedBy:)`, `replace(a, b)` →
  `replacingOccurrences(of:with:)`, `toInt()` → `Int(s)`, `toFloat()` → `Double(x)`, and on an
  array `find` → `first(where:)`, `findIndex` → `firstIndex(where:)`, `indexOf` →
  `firstIndex(of:)`, `any` → `contains(where:)`, `all` → `allSatisfy`, `at` → `element(at:)`,
  `slice(a, b)` → `xs[a..<b]`.

### Fixed

- Hybrid mode (`bloom init --adopt`, `adopt: Expo(…)`): the default entry `index.js` (what
  adoption writes for a `package.json` with no `main`) is the app's own file, as Node reads it,
  not a package named `index.js`; an app with no `metro.config.js` bundles over Expo's default
  Metro config; a debug build asks Metro for the app's entry (`expo-router/entry`), named from the workspace root
  Metro serves (Expo's), not `index`; a `metro.config.mjs` or `.json` is read, and a
  `metro.config.ts` is an error rather than silently replaced;
  a tsconfig alias tries each of its targets in order; and the debug build's cleartext
  attributes merge with an override manifest that sets `usesCleartextTraffic` or
  `tools:replace` itself, instead of writing them twice (an invalid manifest).
- `bloom init --adopt` never writes over an existing `Native/android/` (the app's own
  overrides), and keeps an app config's removal of the network permission.
- An Android app that moves from a `--with-expo` build to `bloom build android` keeps what it
  stored. Bloom's native storage module opens the `@Model` database and the `KeyValueStore` that
  expo-sqlite left in `files/SQLite/`, moving each to `databases/` once, after checkpointing its
  write-ahead log. Before its first read, its `SecureStore` copies the secrets expo-secure-store
  kept, once, honouring each store's key list and retrying on the next launch what the keystore
  could not read. It copies them only into a store no Bloom build has used, so a secret removed
  since never comes back. `FileStore` reads the files expo-file-system kept under their names as
  written (a space, an accent). Before, the app opened empty databases and a new keystore: its
  records were gone and its users were signed out.
- `bloom build android --store` checks every artifact against `$BLOOM_ANDROID_CERT_SHA256`
  before it replaces anything in `.bloom/dist/android/`: a release signed with the wrong key
  fails with the last good release still there. A release with fewer ABIs
  (`BLOOM_ANDROID_ABIS`) removes the dropped ABIs' old APKs.
- `--store` is refused outside `bloom build android` without `--with-expo`: `run android
  --store` installed the app bundle with adb, and the web and Expo builds reported success
  with no store artifacts.
- Review fixes (Devin on #1104, #1105 and #1107):
  - An `as?` from an `any P` at a module's top level no longer throws as the module loads: the
    conformance witnesses come before the items, a value that is not a path is read once without a
    temp, and another module's witness interface is named by an import type.
  - An optional range's `contains`, `count`/`first`/`last` and sequence members (`r?.count`,
    `box?.range.map { … }`) are `none` with it instead of throwing or giving a wrong count.
  - A computed range of indices slices an array (`xs[window()]`, `xs[box.range]`), and so does
    `xs?[1..<3]`.
  - `value /= divisor` of a `Double` by an `Int` no longer truncates.
  - `pairs?.sorted()`, `?.min()` and `?.max()` on an optional list of tuples are `none` with it.
  - A type's `/=` and `%=` operator functions are imported with it across files.
  - `a > b` and `a <= b` of a `Comparable` type read `a` before `b`.
  - `nil` is a name where a name goes (`{ nil: Int }`), never renamed to `none`.
  - An optional `Result`'s `.success(…)` / `.ok(…)` takes its payload type.
  - `.scrollLinked` without its required `over:` is B0207, where it compiled and failed at the draw. (Its code already shipped in 1.11.0, whose notes left it out.)
- React's `lazy` of a Bloom view (`lazy { import("./Panel").then { m in ({ default: m.Panel }) } }`)
  draws the view: its loader is wrapped in the runtime's `lazyLoader`, where React called the view's
  node factory as a component and failed ("Objects are not valid as a React child"). (Its code already shipped in 1.11.0, whose notes left it out.)
- Minor fixes from Devin's review of #1017:
  - A view a TS callback returns with `return` (early, or as its last line) crosses as an element,
    as its last expression did (`presentSheet { s in return Text("…") }` gave a raw node).
  - A list literal with an item that may be `none` is a list of optionals wherever that item is
    (`[title, c ? title : none]`, as `[c ? title : none, title]`).
  - An async TS function that returns another's promise gives that promise's value
    (`Promise<String>`, never `Promise<Promise<String>>`).
  - A TS function that returns a value on one path and may reach its end (`if (ready) return
    'Ready';`) returns `T?`, as TS's `string | undefined`, where Bloom read it as `T`.
- `Package.bloom` is never compiled as a module source: `bloom check`, `bloomc check`/`build`, a
  module's file walk and `bloom-lang-dts` skip it when an app target sits at the package's root
  (`.app("App", path: ".")`), where it gave B0202 `cannot find Package` and B0212 on each member. (Its code already shipped in 1.11.0, whose notes left it out.)
- A layout's `Stack()`, `TabView()`, `Sheet()` and the router's other nodes are imported from
  `@oxy.so/bloom-language/router`, where the root (which has none) failed at module load.
- `Embed(content)` of a value whose first branch is a TS component's element (a closure giving
  `EmptyState(…)` or `Text(…)`) converts it with `toElement`, where React got a raw node.
- A choice of two components given to a TS component's prop (`icon: live ? RiA : RiB`, a
  `ComponentType`) is passed as it is, as one name already was, never converted to an element.
- The items of a TS value whose type is an uninferred generic's (`current ?? []` in TanStack's
  `setQueryData` without its type argument) are left for TS to type, where the emit wrote
  `NonNullable<>[number]`, which Babel rejects.
- A `try` inside a `task { }` no longer makes the closure the task starts in throw (Swift's
  `Task { try await … }`), so `let fire = { task { try await save() } }; fire()` needs no `try`.
- An `async throws` function given where a `() -> Unit` callback is expected fits, as its closure
  `{ try await f() }` already did (`onPress: remove`): nothing awaits it, and its error is its
  promise's rejection.
- A view whose props are all optional is declared `(props?: XProps) => ComposedView` in its
  `.d.bloom.ts`, so TS writes `toElement(X())`, as its doc comment says (TS2554 before).
- The Bloom router: a cold deep link to a sheet (`demo://about`) stays open on Android. The tab
  pager reports the page it starts on as selected, which closed the sheet over it; a page that
  is already the tab in front no longer selects it again.
- The Bloom router: a deep link with a malformed `%`-escape (`demo://post/%E0%A4%A`) opens nothing
  instead of throwing `URIError` out of the link listener.

## 1.11.0

### Breaking

- A range is no longer an `[Int]`: where an array is expected (`total(0..<n)`, `let xs: [Int] =
  0..<n`), it is B0201, and the fix-it writes `Array(0..<n)`. `a..<b` where a `ClosedRange` is
  expected is B0201 too. Sequence members (`(0..<n).map`, `.filter`, `.enumerated()`) and `for`
  are unchanged.

### Added

- The Jest transformer runs `import(x)` under `babel-jest`: where Jest's CommonJS runtime cannot run
  `import()`, a module's `import(x)` (a `.bloom` module's `lazy { import("./Screen") }`, or a TS
  module's `React.lazy(() => import(…))`) becomes `Promise.resolve().then(() => require(x))`, as
  Babel's CommonJS transform writes it, whatever the Babel preset leaves for its bundler
  (`babel-preset-expo` leaves `import()` to Metro). `{ dynamicImport: false }` turns it off.
- The language server finds and renames an exported item across files: references and rename of
  a `public` item, a directory module's item, or one another `.bloom` file declares reach every
  `.bloom` file of its package (or workspace) that names it, the declaration included. Before,
  rename refused an exported item and references were the file's own. On Mention, a view named in
  12 files: references 721 ms cold, rename 213 ms.
- `bloom lsp` adds two features:
  - **Rename** (`textDocument/rename`): renames a name and its references in the file. That covers a local, a parameter, or an item the file doesn't export. An exported item, or a name that isn't valid, is refused with a reason.
  - **Signature help** (`textDocument/signatureHelp`): shows the parameters of the call around the cursor, with the active parameter. A function from this file shows its declaration's header, labels included; one from elsewhere shows its type.
- Swift's associated types: `associatedtype Item`, `: Hashable` (its bound), `= Int` (its default).
  - A conformer gives it with `typealias Item = String`, or its members show it, or the default applies.
  - None given is B0231, and one that misses its bound is B0232.
  - In `<C: Container>`, `C.Item` is a type parameter of its own (`C$Item` in TS). A call gives it from its `C`'s conformance, so `head(IntBag(…))` is an `Int?`.
  - The witness's TS type carries it, as `Container$Witness<Self, Item>`.
  - `any Container` is B0204, as in Swift before 5.7.
  - tree-sitter, the formatter and the highlighters take `associatedtype`.
- **AST:** `Requirement::AssociatedType`.
- **IR:** `RequirementDef.assoc`, `types::assoc_param`, `Conformance.assoc`; a generic function's implicit `C.Item` parameters come after its own, with `(C, C.Item)` bounds named `Container.Item`.
- **CheckResult:** `assoc_generics`.
- `await a + b` reads both `async let`s, Swift's covering `await`. Before, each needed its own `await` (B0227). A throwing one still needs `try` (B0223).
- Swift's `await` at an expression's start covers the operators to its right: `await one() + two() * 3` awaits both Bloom async calls, each where it is. Before, the second was B0201 (`async Int` where `Int` was expected). To the right of an operator, `await` covers its operand only. An `await` covering no async call is B0215. **CheckResult:** `implicit_awaits`, `covering_awaits`.
- Swift's `if case`, `guard case` and `while case`: `if case let .ready(n) = load, n > 1 { … }` matches a value against a pattern, also as one clause of a condition list. A bare name binds the value whole, with no unwrap, unlike `let`.
- `for case let .ready(n) in all` skips each element that does not match, and `for x in xs where x > 0` skips each element the condition rejects. In a view's builder, `for` still takes every element (B0106).
- `bloom fmt` writes `case let`, as a `switch` does. tree-sitter gets a `case_condition`, and `for_statement` takes `case` and `where`. **AST:** `Cond::Case`, `ForStmt.case`, `ForStmt.filter`.
- Swift's `catch Pattern` over an untyped `throws`: `catch ParseError.notANumber(let s)` matches
  that case of a thrown `ParseError`, binding its payload.
- Swift's `Character` surface. `for ch in s` walks a string's characters as grapheme clusters, the way `s.count` counts them. `s.first` and `s.last` are a `Character?`. `ch.isLetter`, `isNumber`, `isWhitespace`, `isUppercase`, `isLowercase` and `isPunctuation` read a character. `String(x)` gives any value as text, as `"\(x)"` writes it. `Character` remains the standard library's `typealias Character = String`. **CheckResult:** `CallRes::Describe`.
- An enum with payloads can be `Codable` (Swift 5.5's synthesis). A case is coded as an object named after it, holding its payloads by their labels: `{"circle": {"radius": 1}}`, with `_0`, `_1` for unlabelled payloads and `{"empty": {}}` for a case without one. An unknown case is a decoding error that names the cases.
- A generic `Codable` enum is not supported yet.
- The standard library gains `jsonCaseKey`.
- Swift's collection API:
  - `xs.reduce(into: initial) { acc, x in … }`: the closure changes `acc`, a copy of `initial`, in place.
  - `xs.contains(where:)`: the built-in `contains(x)` no longer hides it.
  - An array literal is a `Set` where a `Set<T>` is expected (`let s: Set<Int> = [1, 2]`).
  - `Int.max` and `Int.min` are JS's safe-integer bounds.
- **CheckResult:** `set_literals`, `ClosureInfo.returns_first`, `CallRes::Method` with `reduceInto`.
- Swift's `Comparable`: `static func < (a: T, b: T) -> Bool` orders a type. `a < b` calls it, `>`, `<=` and `>=` are read through it, and `xs.sorted()`, `min()` and `max()` use it. An enum of plain cases declared `Comparable` is ordered by its cases, as Swift synthesizes it. tree-sitter reads `static func <`. **CheckResult:** `orderings` (`Ordering::Lt`, `Ordering::Cases`).
- Swift's condition lists: `if let a = x, let b = a.y, b > 0 { … }`, in `if`, `else if`, `guard … else` and `while` (`while let item = queue.next(), item < 10 { … }`, tested at the top of each turn). Each clause holds in turn. Its bindings and narrowing are in scope for the clauses after it and for the block (for `guard`, after it). A clause after the first is evaluated only when the ones before it hold: TS gets one `&&` chain, with a temp set in place for a value read more than once. `bloom fmt`, tree-sitter (`condition` repeats), the spec's EBNF and the highlighters (no new tokens) read it. **AST:** `Cond::List`, and `WhileStmt.cond` is a `Cond`.
- A struct's, an enum's and a class's type parameters can now be constrained, as in Swift: `struct Cache<K: Hashable, V>`, `final class Store<T: Equatable>`, `enum Change<T: Equatable>`, `struct Tagged<T> where T: Equatable`. Before, a struct's were B0106 and an enum's or class's did not parse. Each member, and each member of an extension of the type in its file, is constrained the same, and is passed its witnesses. A type written with arguments is checked against the constraints: `Cache<Point, Int>`, with `Point` not `Hashable`, is B0232. A constraint on a parameter the type does not declare is B0202. **AST:** `StructDecl.constraints`, `EnumDecl.constraints`, `ClassDecl.constraints`.
- Swift's deferred initialization: `let label: String` (or `var n: Int`) with no value, assigned
  later. A `let` is assigned exactly once on every path before it is read; a read before that, a
  second assignment, or an assignment in a loop or a closure is B0405. It compiles to TS's
  `let label: string;`. tree-sitter reads it (`deferred_declaration`) and `bloom fmt` keeps it.
- `_ = value` (Swift's discard) computes the value and drops it, for example `_ = try parse(text)`. Before, it was B0202 (cannot find `_`).
- `/=` and `%=` (Swift's). An `Int`'s `n /= k` truncates toward zero, as `n / k` does. A type's `static func /=` and `%=` are its operator functions (`T$$divAssign`, `T$$remAssign`), and without one the type's `/` or `%` applies. tree-sitter, the vscode grammar and the tmlanguage package read them; highlight.js and Prism already did.
- `item as? Post` from an `any Titled` (Swift's dynamic cast of an existential): the `Post` when the
  value's witness is `Post`'s, else `none`, across modules too. A type that does not conform is
  B0232 there. Before, any such cast was B0213 ("a type that says how").
- Swift's `fallthrough`: a `switch` case's last statement, after which the next case's body runs too, without testing its pattern. A next case that binds names, or a `fallthrough` anywhere else, is B0106. tree-sitter reads it as a control-transfer statement. **AST:** `StmtKind::Fallthrough`.
- A `[String: V]` (a JS object) can now be given to a generic `[K: V]` (`<K: Hashable>`, a `Map`), as Swift allows. It crosses as a copy in the other representation (`new Map(Object.entries(x))`). A `[K: V]` result whose `K` is `String` crosses back to a `[String: V]` as `Object.fromEntries(x)`. Optionals are bridged too, and so is an `inout` argument, which is written back as an object. Before, this was B0201. **CheckResult:** `dict_bridges` (`DictBridge::ToDict`/`ToRecord`).
- `docs/bloom-language-guide.mdx`, "The Bloom Language": a tour of `.bloom` in the order of Swift's book, from constants and optionals to protocols, generics, errors, concurrency, Codable and views. Each of its 41 examples is compiled by `tests/guide.rs` with the standard library in scope, and must produce no diagnostic; a block marked `fails B0403` must report that code.
- `bloom_lang::inferred_returns(source, filename, options)`: for each function declared without `-> T` whose result the checker infers (a hook's), the span of its name and the type as Bloom text that parses again, for example `{ name: String, press: (() -> Void)? }`. A type Bloom can't read comes back as `Foreign<"…">`, and an unsolved one is left out. The codemod uses it to write Swift's required return type.
- A stored property without a type takes its default initializer's type, as Swift's does:
  `var tags = [String]()`, `var counts = [String: Int]()`, `var seen = Set<Int>()`,
  `var at = Date()`, `var note = Note()`. Before, only a literal default could stand in for the
  type (B0101).
- Swift's labelled tuples, `(min: Int, max: Int)`, written `(min: lo, max: hi)`:
  - `t.max` reads the element, as `t.1` does, and a labelled tuple converts to and from `(Int, Int)`.
  - In TS a labelled tuple is still an array, typed `readonly [min: number, max: number]`.
  - Every element is labelled, or none is (B0101).
- A dictionary's element is `(key: K, value: V)`, and `enumerated()` gives `(offset:, element:)`.
- A dictionary's or a set's sequence methods run over its elements: `d.map { $0.key }`, `d.sorted(by: { $0.key < $1.key })`, `d.contains(where:)` and the rest.
  - `filter` gives back a dictionary or a set, as Swift's does.
  - `{ k, v in … }` takes a one-tuple parameter apart.
- Swift's empty-collection initializers, `[Int]()` and `[String: Int]()`, beside `Set<T>()`.
- A `Set` var gains `insert`, `remove`, `removeAll`, `formUnion`, `formIntersection` and `subtract`, all written in place.
- **Breaking:** the standard library's two-parameter `Dictionary.filter((String, Value) -> Bool)` gives way to Swift's `filter((key:, value:)) -> Bool`. A `{ k, v in … }` closure still fits it.
- **IR:**
  - `Ty::Tuple(Vec<Ty>, Labels)`, with `Ty::tuple` and `Ty::entry`.
  - `TypeKind::Tuple(items, labels)` and `ExprKind::Tuple(items, labels)`.
  - `ExprKind::TypeApply { name: "[]", args: [the type] }` for `[T]()`.
  - CheckResult gains `elements_of`, `collected`, `splat_closures` and `empty_inits`.
- Swift's `lazy var`, on a class: it is computed on its first read, once, and set as a `var` is.
  - It lowers to an empty field `lazy$x: T?` and a computed `x`, which fills the field.
  - In an `@Observable` class the field is never observed, as Swift requires `@ObservationIgnored`.
  - A value that is not a literal must name its type (B0106).
  - **Current limit:** a struct has no `lazy var` (B0106), because its getter would change the value.
  - tree-sitter, the formatter and the highlighters take the `lazy` modifier; `lazy(() => import(…))` stays a call.
- **AST:** `Modifiers.is_lazy`.
- Swift's `mutating func` on a struct or an enum: the member changes `self`, and a call on a `var` (or a `var`'s field) writes the changed copy back to its place. A copy taken before keeps its value. Calling it on a `let` is B0403, and `mutating` in a class is B0106. tree-sitter's `member_modifier` takes `mutating`. **AST:** `Modifiers.is_mutating`. **CheckResult:** `mutating_receivers`.
- Swift's nested functions: a `func` declared in a function's body sees the names around it and itself, so it may recurse, and is called by its labels. It is emitted as a JS function in place. A nested generic function is B0106 for now. `bloom fmt` and tree-sitter read it. **AST:** `StmtKind::Func`.
- A type nested in a generic type now captures its parent's type parameters, as in Swift; before, it was B0106. Inside `struct Paged<T>`, `Page` is `Paged<T>.Page` and sees `T`. Outside, it is written `Paged<Int>.Page`, in types and in calls. It is hoisted as `Paged.Page<T>` (TS `Paged$Page<T>`), with the parent's parameters first. A nested type's own parameter that repeats the parent's is B0217. A protocol nested in a generic type, and a type nested in an extension of a generic type, stay B0106. The parser, the formatter, tree-sitter (`user_type` takes arguments after any name of the path) and the TextMate, highlight.js and Prism grammars read `Paged<Int>.Page`. **AST:** `TypeKind::Named.split`, and `Requirement::Func.decl` is boxed.
- `nil`, Swift's spelling of `none`, is the same value in expressions and patterns (`return nil`, `x == nil`, `case nil:`). The formatter keeps the spelling that was written, and `none` stays the standard library's. tree-sitter, the vscode grammar, highlight.js and Prism mark it as a literal. Before, `nil` was B0101 with a hint to write `none`.
- Swift's operator functions: a type's `static func +` (`T$$add`) is what `a + b` calls.
  - The same goes for `-`, `*`, `/`, `%` and `static prefix func -` (`T$$neg`).
  - `p += q` calls a declared `static func +=` (its `inout` gives `p` back), or falls back to the type's `+`.
  - A file that names the type imports these functions with it, and its `<` too, which another file's `a < b` used to lack.
  - The formatter keeps `static func + (`.
  - tree-sitter reads operator names and the `prefix` modifier, and the highlighters scope `prefix` before `func`.
- `mutating` is now highlighted as a modifier in tree-sitter.
- **AST:** `Modifiers.is_prefix`.
- **CheckResult:** `operator_calls`, `assign_operators`.
- Swift's optional pattern: `case let n?:`, `case (let a?, nil):` and `if case let n? = x` match a
  value that is not `none` and bind it (the `.some(n)` case), and `bloom fmt` keeps the `?`.
  tree-sitter reads it, and reads `..<n` and `...n` anywhere an expression goes.
- Swift's property observers: `var count: Int = 0 { willSet { … } didSet(old) { … } }`. `willSet` sees `newValue` and `didSet` sees `oldValue` (or the names written). Both run around every write, `+=` and mutating calls such as `items.append(x)` included, but not in the type's own `init` or inside the observers themselves, so a clamping `didSet` does not recurse. They lower to the property's setter (`T$set$count`), and a struct's write goes to a copy written back to its place. A `let` with observers is B0106.
- A member of an extension of a built-in type (`Array`, `String`, `Dictionary`, `Set`) now reads that type's own members on its implicit `self` (`filter { … }` without `self.`), as Swift's does.
- tree-sitter reads `{ get { … } set(v) { … } }` and `{ willSet { … } didSet { … } }` as an `accessor_block` of `accessor`s, not as a block of calls. The TextMate, highlight.js and Prism grammars scope the four words as keywords. **AST:** `TypeMemberKind::Stored.observers` (`Observers`).
- Swift's property wrappers: a `@propertyWrapper` struct or class, with `wrappedValue` (and optionally `projectedValue`).
  - They wrap a struct's or class's stored `var`, or a local at its function's top level.
  - `@Clamped(hi: 10) var level = 5` stores `_level = Clamped(wrappedValue: 5, hi: 10)`. `level` reads and writes through `wrappedValue`, and `$level` is `projectedValue`.
  - Wrappers compose in Swift's order.
  - Dispatch is static and lowered before checking.
- **Current limits:**
  - A user's wrapper on a view's property is B0106. A view keeps `@State`, `@Binding` and `@Environment`, and Swift's `DynamicProperty` is not supported yet.
  - A wrapped local inside a nested block is B0106.
  - A struct's memberwise construction doesn't take the wrapped value.
- tree-sitter, the formatter and the highlighters take `@propertyWrapper` and wrapped locals.
- **AST:** `VarStmt.wrappers`.
- Swift's ranges: `a..<b` is a `Range<Bound>` and `a...b` a `ClosedRange<Bound>`, for any
  `Comparable` bound (`0.0...1.0`, `"a"..."m"`), a `{ lowerBound, upperBound }` value at run time.
  They have `lowerBound`, `upperBound`, `isEmpty` and `contains(x)`, and with `Int` bounds they are
  a `Collection`: `count`, `first`, `last`, `for`, and every sequence member (`map`, `filter`,
  `enumerated`, …). `for i in r` over a range value is a counting loop, and nothing builds an
  array unless it needs one. `xs.indices` is a `Range<Int>`. `Range<T>` and `ClosedRange<T>` are
  built-in type names, and the standard library's `ClosedRange` struct is gone.
- A range of indices slices an array: `xs[1..<3]`, `xs[1...2]`, `xs[r]`, and Swift's one-sided
  `xs[2...]`, `xs[..<n]`, `xs[...n]` (JS's `slice`). A slice is not assignable (B0205), and a
  one-sided range outside a subscript or a pattern is B0201.
- Swift's raw-value enums: `enum Tab: String { case home; case search = "srch" }` and `enum Level: Int { case low = 1; case mid }`. A `String` case's raw value defaults to its name, and an `Int` case's to the one before plus one. In TS a case is its raw value, so the enum is TS's own string or number union. `tab.rawValue` is the value, and `Tab(rawValue: s)` gives the case or `none`. Raw values are literals of the raw type and unique (B0217), and a raw-value case has no payload (B0106). `bloom fmt` and tree-sitter's `enum_case` keep `= value`. **AST:** `Variant.raw`. **IR:** `VariantDef.raw` (`RawValue`), `FieldRes::RawValue`, `CallRes::RawInit`.
- Swift's `repeat { … } while c`: the body runs at least once, and `c` decides each further turn.
  - It emits JS's `do … while`, and `continue` goes to the condition.
  - It takes a label, as a `while` does.
  - tree-sitter reads it as `repeat_while_statement`.
- **AST:** `WhileStmt.repeat`.
- `.ok(v)` and `.err(e)` make a `Result` wherever one is expected: a `return`, a ternary's branch or an annotated `let`. Before, they were B0212 ("which type's case is `.ok`?"), and only `ok(v)` and `err(e)` worked.
- `Result`'s cases also go by Swift's names, `.success` and `.failure`, beside `.ok` and `.err`. They are the same cases, with the same TS shape. They make a Result (`Result.success(v)`, or `.failure(e)` where one is expected) and match one in a `switch`. A backend reads a name through `check::result_case`.
- Swift's same-type requirements: `where U == T` on a function, and `extension Array where Element == String { … }`, whose members belong to `[String]` only, with `Element` being `String` in them. It can be mixed with conformances (`where T: Equatable, U == T`). On a type's own declaration it is B0106. `bloom fmt` and tree-sitter's `where_clause` read it. **AST:** `FnDecl.same_types`, `ExtensionDecl.same_types`.
- `.scrollLinked(over:scale:x:y:opacity:anchor:)` compiles, and each labelled argument is checked against its field type: `over` is a `ClosedRange<Double>` (`0...expandedHeight`), `scale`, `x` and `y` are `Double`s, `opacity` is an opacity token, and `anchor` takes `.center`. Typed object fields gain the `range` kind.
- A labelled modifier argument to a typed object is now checked against its field. Before, it went unchecked.
- An implicit member (`.center`) resolves to the token it names wherever a token set is expected.
- Swift's `static var` is the module's `T$$x`, a JS module `let`:
  - `Counter.count = v` and `+=` write it.
  - In a static member, a bare `count` is `Self.count`.
  - In a type's own body, `Self.count` and `Self(…)` name the type.
  - A list, dictionary or set in one is copied on write.
- Current limit: only the declaring file writes a `static var`. Another file reads its current value, and its write is B0403. A module holds no shared mutable state, and lifting the limit later breaks nothing.
- A module-level `var` (a `static var` or a `private var`) is never owned by copy-on-write: another file reads it through its import, so a write in place would show through there.
- A `static let` assigned is B0403, where it used to be accepted silently.
- A struct's stored property takes its literal default's type, as in Swift: `var count = 0`, `var ratio = 0.5`, `var title = "…"`, `var on = false`. Before, it was B0101 ("needs a type"). A default that isn't a literal still needs its type written.
- Swift's subscripts: `subscript(row: Int, col: Int) -> Int { get { … } set { … } }`, or a getter alone. `grid[r, c]` reads it and `grid[r, c] = v` (`+=` too) writes it: a class's in place, a struct's on a copy written back to its place. A type may have several, told apart by their parameters. Assigning through a get-only one is B0403, and an index with no subscript of its count is B0207. `bloom fmt`, tree-sitter (`subscript_declaration`; a `subscript_expression` takes several indices) and the TextMate, highlight.js and Prism grammars read it. **AST:** `TypeMemberKind::Subscript`; an index of several is an `ExprKind::Index` of an `ExprKind::Tuple`.
- `switch (a, b)` over a tuple, with tuple patterns (`case (0, true):`). Before, it was read as a call of something named `switch`; a call of that name is still written without the space (`switch(x)`).
- Swift's range patterns: `case 0..<50:`, `case 50...89:`, `case 90...:` and `case ..<0:`, also in `if case 0.0..<1.0 = x`. Each is tested against its bounds in place. `bloom fmt` and tree-sitter (`range_pattern`) read them. **AST:** `PatternKind::Range`.
- The TS-to-struct interop rule (spec 10). A value of a TS-declared type fits where a Bloom struct is expected when every field the struct declares fits; an optional field may be absent. This is structural, as TS is, but only at the TS boundary. Bloom-to-Bloom stays nominal.
- The struct is a copy of its declared fields alone:
  - An extra TS field never reaches `==`, Hashable, Codable, `description` or copies.
  - A write to the struct never reaches the caller's TS object.
- A field that doesn't fit is B0201, naming it.
- **CheckResult:** `ts_structs`.
- Tuples compare lexicographically, as in Swift: `(a.major, a.minor) < (b.major, b.minor)`, with `<`, `<=`, `>` and `>=`. This covers up to six elements, each a number, string or date, a `Comparable` type, or a tuple. Such tuples sort with `sorted()`, `min()` and `max()`, and fill a generic `T: Comparable`.
- Swift's variadic parameters: `func sum(_ xs: Int...) -> Int` takes any number of `Int`s, and `xs` is an `[Int]` in the body. It is the same rest parameter as `..xs: [Int]`, and `bloom fmt` keeps whichever spelling is written. tree-sitter's `parameter` takes `...`.

### Changed

- `native: .island` modules are **experimental** until #1067 lands and `bloom-native` ships in the compiler's platform packages. No published compiler has a native backend yet, so `bloom build android` with islands needs `BLOOM_NATIVE` set to a `bloom-native` binary. The toolchain and native-runtime docs say so.
- `bloom check` and `bloomc build` run their files on one thread pool for the life of the process, instead of fresh threads per pass. Each worker's caches (TS files, module signatures) carry over from the interface pass to the compile pass. On Mention's 264-file corpus at 16 jobs, a cold check went from 4.5 s to 3.5 s (same diagnostics).
- `bloom check` reads each imported `.bloom` module's signatures once.
  - Before, it read them again for each directory that imported the module, because `a/../b.bloom` and `b.bloom` were separate cache keys. A read inside an import cycle (the stdlib's modules import one another) was never cached either.
  - On Mention's 264-file written corpus, in a release build: a cold check went from 31 s to about 5 s, and 43 s to 14 s on one job. The diagnostics are the same.
- 43 more errors say how to fix them, including:
  - every `Package.bloom` manifest error (arguments, labels, strings, arrays, versions, platforms, targets, dependencies);
  - the parser's malformed members, tuples, accessors, `==`, a second `body`, and an unclosed bracket;
  - `return` without a value, `.x` and `?.` on optionals, `await` of an `async let`, a JSON read, a tuple-closure's names, an `inout` argument without `&`, and an unexpected character.
- 19 diagnostics remain without a help line (`tests/diagnostics.rs`).
- Sixty-eight errors gain a `help` line that says how to fix them:
  - argument counts, an extra argument, missing TS arguments;
  - a parameter or field given twice;
  - `+=` of a non-number;
  - indexing what has no subscript;
  - an operator a type lacks;
  - branches of two types;
  - `for … in` over a non-sequence;
  - the built-in calls' argument shapes (`Regex`, `Array(…)`, `import(…)`, `EnvironmentKey`, `catching`, `Binding`);
  - a trailing closure nothing takes;
  - struct arguments by name and spread order;
  - an enum case's payload count;
  - type arguments, key paths, `Partial`, raw values, imports of names a module lacks, misplaced `fallthrough`, unassignable places, unknown fields, members, methods and subscripts, tuple indices, builder parameters, a component's missing props, conformance and constraint failures, and a module imported twice.
- A gate (`tests/diagnostics.rs`) counts the diagnostics built without one (now 59 of 399), and a new diagnostic must come with its help line.
- An enum with payloads is now TS's own discriminated union, both ways, tagged by `kind`: `enum Rows { case lane(post: Post); case empty }` is `{ kind: "lane"; post: Post } | { kind: "empty" }`. Before, it was `{ tag: "lane"; … } | "empty"`. TS code builds and reads such values as it does its own unions, and a `switch` matches a value TS built. `@jsTag("type")` before the enum picks another tag field, and a payload label equal to the tag is B0217. An enum of plain cases stays a string union, and no `Codable` format changes (payload enums are not `Codable` yet). Main's ruling, for Mention's object unions (lang-mention-18). **IR:** `Def.js_tag`.
- A module's file list is walked once and reused while no directory in it changes. Before, every file's compile walked the package tree again, up to four times.
- On Mention's PostItem in `bloom lsp`, an edit's diagnostics went from 194 to 89 ms and completion from 242 to 121 ms. A cold `bloom check` of the 264-file corpus went from 3.5 s to 2.7 s.
- `BLOOM_PHASES=1` prints each compile's parse, module-resolution and check times to stderr.
- `.opacity(0.5)` is still refused, since every value is a token, but now carries a fix-it to the rung it equals: `"half"`; `0.4` becomes `"40"` and `0.125` becomes `"12.5"`. A fraction with no rung (`0.55`) keeps the plain help line.
- Module resolution checks whether an import names one of the module's own files against a set of its paths, canonicalizing each path at most once. Before, each import canonicalized both paths for every file of the module.
- Results on Mention's corpus, in a release build:
  - `bloom lsp` on PostItem: an edit's diagnostics take 48–59 ms (was 89 ms), and completion 72–79 ms (was 121 ms).
  - A cold `bloom check` of the 264 files takes 1.6–2.0 s (was 2.7 s), meeting the under-2 s target.

### Performance

- A Bloom app's start-up warm-up (the WebView cookie store and OkHttp's call path, #1036) starts once React Native's first instance is up, at background priority, instead of in `Application.onCreate`, where it ran beside React Native's own start. On Mention's hybrid build (medians of 12 cold starts, before the splash hold), it reached JS `main` at 560 against 585 ms, the first feed row at 1,132 against 1,296 ms and the first feed image at 1,444 against 1,963 ms.

### Fixed

- `bloom new` writes a 2.0 root view, `public struct App: View { public var body: some View { … } }`, instead of the retired 0.x `public view App` (B0950). Found by lang-native-android-7 while checking 1.9.0.
- A build with `native: .island` modules and no `bloom-native` now says the native backend was not found beside bloomc or on PATH (this release does not ship it yet), and to set `BLOOM_NATIVE`. Before, it showed the PATH lookup's own error ("Permission denied").
- `await` of a TS call returning `void | Promise<void>` (read `Promise<Unit>?`) or `Promise<T> | undefined` is now accepted, as JS awaits either. The call is waited for and a rejection reaches the `catch`; before, B0215 said there was nothing to wait for, and dropping the `await` let a `defer` run before the promise settled. The result is `T?` (`Unit` for `void`). Such a type is emitted as TS's `Promise<void> | void`, so a TS `Load` callback still fits it. Repro from lang-mention-18 (Mention's UnpublishedSheet).
- `Icon(.hand)` and `Icon(.link)`: a glyph of Bloom's set with no Line/Fill pair is its bare name
  (`RiHand`, `RiLink`), where it was B0502 for a missing `RiHandLine`.
- `catch let e as ParseError`, where `ParseError` is a Bloom enum, runs only for one of its values
  (tested by its cases). Before, it caught every error, so a JS error or another enum's value
  reached it typed as a `ParseError`, and the catches after it never ran.
- A generic `T: Comparable` is now given its type's `<` beside its `==`: JS's for numbers, strings and dates, a type's `static func <`, or an enum's case order. Before, `a < b` and `sorted()` on a `T` were JS comparisons, which ordered structs and enums wrongly. A type that does not order is B0232. **IR:** `Bound::Comparable`, `WitnessArg::Lt`, `Ordering::Native`, `Ordering::Witness`.
- A `Foreign<"…">` alias of a TS discriminated union that names no other type (`{ kind: 'lane'; id: string } | { kind: 'sources'; sources: string[] }`) is now the TS type it is, as the same union in a `.ts` file is. A `switch` on its tag narrows it, and each member's fields are typed (`rows.sources.enumerated()`). Before, B0601 refused matching a `Foreign` value. Any other `Foreign<"…">` stays TS's to check. Repro from lang-mention-18 (Mention's `PostMenuSubmenuRows`).
- A `Foreign<"…">` alias of a TS discriminated union may now name types its file imports, whether TS types or Bloom ones.
  - It is read with those names, beside the declaring file, so a `switch` on its tag narrows it and its fields are typed in every file that imports it.
  - It was B0601.
- In the emitted TS, a `Foreign` alias whose text names its own file's imports is written by its name, wherever it is declared or imported, instead of having its text inlined. That text may name types only its own file imports.
- **CheckResult:** `foreign_aliases`.
- `Self` in a protocol now means the conforming type. In a protocol extension's signature, `func doubled() -> Self` on a `Size` gives a `Size`, not an `any P`. In a requirement, `func with(…) -> Self` read through a `T: P` gives a `T`, and the witness's TS type writes it as `Self` rather than `unknown`. A requirement's `Self` result read through an `any P` stays untyped for now.
- `prices.reduce(0, +)` over `[Double]` compiles: an initial number literal is typed by the
  combining function, as Swift types a literal in context, where it was an `Int` before the
  function was seen (B0201). `prices.reduce(0) { $0 + ($1 > 100 ? 1 : 0) }` still counts in `Int`.
- `$0.0` (a closure's shorthand argument's tuple index, `zip(a, b).map { $0.0 }`) is read as one, not as `$` and the float `0.0`. Before, it was B0101.
- The standard library gains Swift's `stride(from:through:by:)`, which includes its end, beside `stride(from:to:by:)`.
- A value typed as a TS component (`let Playground: ComponentType? = …`) is drawn as an element in a view, as an imported TS component is. It used to be called as a plain function, so its hooks ran outside a render.
- A Bloom callback whose result crosses into a TS `=> T | null` that does not allow `undefined` now returns `none` as `null` (an optional `x` as `x ?? null`). That covers a closure given for a TS parameter or a TS object type's field (`choose { key in names[key] }`), and a Bloom function value given there (`choose(named)` is wrapped). Where TS allows `undefined`, the result stays `undefined`. This finishes main's `T | null` interop ruling. **IR:** `FnTy.ret_null`, `ClosureInfo.null_ret`.
- The TS-to-struct rule takes a field whose TS type Bloom cannot read. An index signature like `@oxy.so/contracts`' `UserNameResponse` (`[key: string]: unknown`) is one. The struct is read from it by its declared fields' names, TS checks each read, and an absent value stays absent. Before, it was B0201.

## 1.10.0

### Compatibility

- `native: .island` modules (Compose islands, ADR 0003, since 1.9.0) are experimental: the Kotlin
  bloomc generates for them has not yet been compiled and run end to end with `bloom-native`, so an
  app should not rely on them until that build passes.

### Added

- Swift's computed properties with `get` and `set`: `var full: String { get { … } set(value) { … } }`, where `set { … }` names the new value `newValue`. `x.full = v` calls the setter, lowered to `T$set$full`.
  - A class's setter sets its fields in place.
  - A value type's setter runs on a copy, which is written back to the place (`x = T$set$full(x, v)`, Swift's mutating setter), so the place must be a `var` (B0403).
  - `x.full += v` reads the getter first.
  - Assigning a computed property that has no `set` is B0403.
- **AST:** `TypeMemberKind::Computed.setter`, `Setter`. **CheckResult:** `AssignRes::Setter`.
- Arrays and dictionaries are written in place (copy-on-write, Swift's value semantics). A local `var` of a `[T]` or a `[String: V]` that is written in place owns its storage, and on TypeScript each write is one JS write, O(1). These writes are `xs[i] = v`, `xs[i] += 1`, `table[k] = v`, `xs += ys`, a mutating member, and passing `&xs`. The `var` is copied only where its storage could be shared: when it is set from a value another name may hold, and where its value escapes (bound to another name, passed, stored, or a closure's result). A write is never seen through another name. 35,937 element writes went from 3 s to milliseconds.
- Swift's mutating members on a `var`, a `@State` or a field.
  - On an array: `append(_:)`, `append(contentsOf:)`, `insert(_:at:)`, `remove(at:)`, `removeFirst()`, `removeLast()`, `removeFirst(_:)`, `removeLast(_:)`, `popLast()`, `removeAll()`, `removeAll(where:)`, `swapAt(_:_:)`, `sort()`, `sort(by:)` and `reverse()`. An index out of range traps.
  - On a dictionary: `removeValue(forKey:)`, `updateValue(_:forKey:)` and `removeAll()`.
  - On a `let`, a mutating member is B0403.
- `Array(repeating:count:)`.
- `inout` parameters (Swift's), passed as `&place` and written back when the call returns.
  - A missing `&`, a stray `&`, and `inout` in an `async` function are B0406.
  - An array passed from a `var` is that `var`'s own storage, written in place.
  - On TypeScript, the function returns the parameters after its result: `xs`, `[a, b]` or `[result, xs]`.
- **CheckResult:**
  - New: `CallRes::Mutating`, `CallRes::ArrayRepeating`, `CheckResult::mutations` and `CheckResult::inouts`.
  - `ParamTy.inout` and `Param.inout`.
  - `ExprKind::InOut`.
- A TS union kept as it is (`width: Foreign<"number | '100%'">?`) narrows by `==` and `!=` on its literals, as TS narrows it: where `width == "100%"` holds it is that literal, where it fails the other members, read as Bloom reads them (`number` is `Float`). A frame's side may be `none` (Swift's `frame(width: CGFloat?)`), and a conditional given to a points parameter is a token or points branch by branch, so TS's `.frame({ width: width === '100%' ? 'full' : width })` compiles as written (Mention's CommerceCard).
- Swift's `Dictionary<Key: Hashable, Value>`: `[K: V]` with any `Hashable` key, such as `[Int: Int]`, `[Double: Int]` or `[Point: String]`. `[String: V]` keeps its JS-object form. Other keys are a JS `Map`: an `Int`, `Bool` or fieldless-enum key uses it directly, and any other key uses the language's `KeyedMap`, which finds a key by `==`. A struct key is found by its fields and a payload-enum key by its case and payload. As in Swift, `-0.0` is `0.0`, and each `NaN` is its own key that no lookup finds.
  - Members: literals (`[1: "a"]`), `table[k]`, `count`, `isEmpty`, `keys`, `values`, `for (k, v) in table` and `==`.
  - Written in place on a `var` or an owned class field: `table[k] = v`, `removeValue(forKey:)`, `updateValue(_:forKey:)` and `removeAll()`.
- `Hashable` is checked and synthesized. A dictionary's key and a set's element must be `Hashable`, or the use is B0232. `Hashable` covers the built-in values, fieldless enums, and structs and enums declared `Hashable` whose members are `Hashable` (B0231 when a member is not), plus optionals, arrays, sets and dictionaries of them. A `Set` of a struct or payload enum is the language's `KeyedSet`. `Set`'s `inserting`/`removing` keep the set's class.
- The theme engine's caches can be written `[Double: Int]` with `cache[k] = v`. As a class's private field, that is written in place.
- A payload enum compared with a case (`shape == .dot`) type-checks in TS.
- **IR:** `Ty::Dict(K, V)`, `Def.hashable`, `Recv::Dict`.
- Swift's hour symbol in the standard library's `Date.FormatStyle`: `.hour(.defaultDigits(amPM: .abbreviated))`, `.hour(.twoDigits(amPM: .wide))` and `.defaultDigitsNoAMPM` / `.twoDigitsNoAMPM` (`HourStyle`, `AMPMStyle`). As in Swift, the hour is in the locale's clock, with its AM/PM where that clock has one: TS's `{ hour: '2-digit' }` is `.hour(.twoDigits(amPM: .abbreviated))`, "06 PM" in English and "18" in Spanish. `amPM: .omitted` drops the day period ("6" in English). Intl has one width of the AM/PM, so `.narrow`, `.abbreviated` and `.wide` write the same. `hour(_:)` takes a `HourStyle?` now, not a `DigitStyle`.
- A style's locale and clock: `DateFormat.locale(_:)` (Swift's `Date.FormatStyle.locale(_:)`) writes for that `Locale` over `formatted`'s `locale:`, and `Locale(identifier:hourCycle:)` with an `HourCycle` (Swift's `Locale.HourCycle`: `.zeroToEleven`, `.oneToTwelve`, `.zeroToTwentyThree`, `.oneToTwentyFour`) chooses its clock. TS's `hour12: true` is `.locale(Locale(identifier: locale, hourCycle: .oneToTwelve))`, Intl's `hourCycle: 'h12'`. The field map handed to `formatDateFields` may carry `locale`, `hourCycle` (`h11`, `h12`, `h23`, `h24`) and `amPM: "omitted"`, which a native runtime reads too.
- Swift 5.7's optional binding shorthand: `if let name { … }` and `guard let items else { … }` unwrap the name into itself (`if let name = name`). `bloom fmt` keeps the short form, and tree-sitter-bloom parses it. The checked tree is the long form: a `Cond::Let` whose value is the name, with the pattern's span.
- `Int`'s bit and overflow operators, Swift's, with 64-bit two's complement semantics on every backend.
  - `&`, `|`, `^`, `~`, `<<` and `>>` (smart shifts: a negative count shifts the other way, and 64 or more shifts every bit out).
  - The wrapping `&+`, `&-` and `&*`.
  - The compound assignments `&=`, `|=`, `^=`, `<<=` and `>>=`.
  - Precedence is Swift's: shifts bind above multiplication.
- On TypeScript, a tree of these operators is one BigInt expression, so only its result has to fit an `Int`'s exact range there (±(2^53 − 1)). A 32-bit hash or an ARGB colour is exact. A lone `a & b` of 32-bit values is JS's own operator.
- **AST:** `BinaryOp` gains `BitAnd`, `BitOr`, `BitXor`, `Shl`, `Shr`, `WrapAdd`, `WrapSub` and `WrapMul`; `UnaryOp` gains `BitNot`; `AssignOp` gains `BitAnd`, `BitOr`, `BitXor`, `Shl` and `Shr`.
- `@jsOptions` on a function keeps a TS options-object ABI. `@jsOptions func shouldScroll(tab: Tab, isWeb: Bool = false)` is called with labels in Bloom and takes one object in TS, `shouldScroll({ tab, isWeb })`. A defaulted parameter is an optional field, and when every parameter has a default the object may be left out. `bloom migrate` writes it on functions it migrates from an options-object signature, so their TS callers keep their calls. A parameter labelled `_`, a rest parameter and a type's member are B0106. **CheckResult:** `FnTy.options` is new. Natively a `@jsOptions` function is a function of labelled parameters.
- Swift's key paths in full: `\.field` and `\T.field` literals, `KeyPath<T, V>` and `WritableKeyPath<T, V>`, and `x[keyPath: k]` read and written on a value type's `var` copy or a `@State` (`next[keyPath: key] = value`), so a TS computed-key update (`{ ...prev, [key]: value }` with `key: keyof T`) has its Bloom form. In TS a key path is its field's name (`$KeyPath<T, V>`): the read is `x[key]`, the write `{ ...x, [key]: value }`. **AST (additive):** `ExprKind::KeyPathIndex(object, key)`. **CheckResult (additive):** `AssignRes::KeyPath { local, state }`. tree-sitter-bloom: a `subscript_expression` may take the `keyPath:` label.
- Swift's `+` on arrays: `a + b` of two arrays of one element type is a new array, `a`'s elements then `b`'s, and `xs += ys` (on a `var` and a `@State`) is `xs = xs + ys`. The TS is a spread with a literal's items in place (`["first"] + a + ["last"]` is `["first", ...a, "last"]`). Before, both were B0201. The checked tree is a `Binary(Add)` typed `[T]`: Kotlin's and Swift's own `+` on lists.
- Swift's `String(localized: "key", defaultValue: "…")` and `String.localized(_:args:count:locale:defaultValue:)`. A key no catalog has shows its default, with `{name}`s and `{count}` filled; without one it shows the key. That is i18next's order. A key missing from the catalogs is then a warning (B0843), not B0840; a known key is checked as before. The runtime's `localize` takes the default as its fifth argument.
- Foundation's math is public in `Bloom.Math`, with the same double on every backend (fdlibm: V8's `Math` on TypeScript, `StrictMath` on the JVM). It covers `cbrt`, `asin`, `acos`, `atan`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh`, `exp2`, `expm1`, `log1p`, `trunc` and `fmod`, plus `Double.truncatingRemainder(dividingBy:)`. `cbrt` is the true cube root, negative for a negative input, where `pow(x, 1.0 / 3.0)` misses.
- Swift's nested key paths: `\.author.name` and `\Post.editor?.handle`.
  - `?.` reads through an optional and makes the value optional (`KeyPath<Post, String?>`). Writing `.` through an optional, or `?.` through a value, is B0201, with the fix-it.
  - A nested key path is writable (`WritableKeyPath`) when every segment is a struct's stored `var`. Otherwise B0403 names the segment that is not. A write through a `none` changes nothing.
- Key paths as functions (Swift's SE-0249): `posts.map(\.author.name)` and `\.title` where a `(S) -> V` is expected.
- On TS, a key path literal reads as its chain (`post.author?.name`). A key path value is read through `$keyPath` and written through `$keyPathSet`, which rebuilds each level it crosses. A one-field key path is still its field's name, and a nested one is its fields' names.
- **AST:** `ExprKind::KeyPath.chained`. **CheckResult:** `key_path_fns`.
- Swift's nested types. A `struct`, `enum`, `class`, `protocol` or `typealias` may be declared inside a struct, enum, class, view or `extension`. Outside its parent it is named by its path, in types and in expressions: `Locale.HourCycle`, `Locale.HourCycle.oneToTwelve`, `Outer.Inner(x: 1)` and `extension Locale.HourCycle`. Inside its parent, unqualified, it is the nested type, innermost first. That covers the parent's members, its nested types and an `extension` of the parent in any file. A nested type and a member of one name are a redeclaration (B0217). A type nested in a generic type is B0106 for now. In TS the path is written with `$` (`Locale$HourCycle`, its members `Locale$HourCycle$label`). The standard library's `HourCycle` is now `Locale.HourCycle`, and the old name is a deprecated `typealias`. **AST:** `TypeMemberKind::Type`, `AliasDecl.typealias`. **IR:** a `Def`'s name may contain `.`.
- `@available(*, deprecated)` and `@available(*, unavailable)` on any declaration, with `message:` and `renamed:`. A use of a deprecated declaration is a warning (B0951) and a use of an unavailable one is an error (B0952). With `renamed:`, the rename is the fix-it. A use inside a deprecated declaration is not reported, as in Swift.
- Swift's `typealias`. 0.x's `type X = T` still parses, with a B0951 warning whose fix-it is `typealias`.
- `bloom fmt --fix` applies the fix-its of deprecations (B0951) before formatting. The language server answers `textDocument/codeAction` with each diagnostic's fix-it as a quick fix.
- Swift's numeric initializers of a number: `Int(x)` truncates a `Double` toward zero (`Math.trunc`), and `Double(n)` / `Float(n)` of an `Int` is the number, so `Double(a) / Double(b)` divides exactly; neither is optional. `Int(s)` / `Double(s)` of a string stay its number or `none`. Anything else is B0201. **IR (additive):** `CallRes::Convert { int }`.
- Operators as functions (Swift's): an arithmetic or comparison operator passed as an argument (`xs.reduce(0, +)`, `xs.sorted(by: >)`) or in parentheses (`let add: (Int, Int) -> Int = (+)`) is the closure `{ $0 + $1 }`, typed by the function type expected there. **AST (additive):** `Closure.operator: Option<BinaryOp>` marks it; its `params` (`$0`, `$1`) and `body` (the binary) are an ordinary closure's, so a backend needs nothing new, and `bloom fmt` prints the operator back. tree-sitter-bloom: `operator_function`.
- Swift's protocol extensions: `extension Titled { func shout() -> String { title.uppercased() } }` gives the member to every conforming type. Its body reads the protocol's requirements on `self`, implicitly.
  - It is statically dispatched over the conforming type, `Titled$shout<Self: Titled>`: `post.shout()` is `Titled$shout(post, Post$$Titled)`, a `T: Titled` passes its witness, and an `any Titled` is opened (`item.self`, `item.w`).
  - The conformer's own member of the name wins. An extension member that is a requirement is its default implementation, which a conformer without one gets as its witness.
  - `extension Titled where Self: Pinned` gives its members only to a type that is both.
- **IR:** `ExtensionDecl.constraints`, `Witnessed::Default`, `WitnessArg::Opened`, `CheckResult::opened`.
- Swift's initializers for structs, enums and built-in types. `init(…)` sets `self` field by field (`self.celsius = v`, or `celsius = v`) or whole (`self = …`), starting from the fields' defaults, and the call gives `self`. Every stored field without a default is set on every path before it returns, and none is read before it is set (B0405, definite initialization). `init?(…)` is failable: it gives `T?`, and `return none` fails it. A struct whose own body declares an `init` has no memberwise one (B0207), while an `init` in an extension keeps it. An enum's `init` is called by its labels, `Size(count: 3)`. The standard library's `Date` and `Regex` inits now write `self = …`. **CheckResult:** `Def.own_init` is new.
- A Bloom struct fits a TS object type it satisfies, as TS checks it (`normalizedHandle(card)` with `user: UserHandleInput`, `AccountAvatar(account: card)`): each of the TS type's required fields is a stored field of the struct of a fitting type, optional ones may be missing, and an all-optional TS type needs one field in common. A struct is a plain object of its fields, so nothing is converted. Bloom to Bloom stays nominal; a `@Transparent` struct and a class do not fit this way.
- A function that does not await fits an `async` function type, as in Swift: `let one: () async -> Int = { 1 }` and `run(count)` with `func run(_ work: () async -> Int)` were B0201. A closure there is emitted `async`; a function value is wrapped (`async (...$args) => count(...$args)`), so the caller still gets a promise. **CheckResult (additive):** `async_wraps`, the expressions given as an `async` function, and a closure's `ClosureInfo.is_async` is `true` where an `async` type is expected, `await` or not.
- A TS error class (`export class PollContractError extends Error {}`, any class whose base's name ends in `Error`) is a value and a type, never a component: `err is PollContractError` and `err as? PollContractError` of a caught error or a TS value are `instanceof` (Swift's `e is C`), so `if let e = err as? PollContractError { e.code }` reads its members. Before, its name was B0204 as a type. **CheckResult (additive):** `is_tests` holds `Ty::Foreign(<the class's name>)` for such an `is` or `as?`.
- The language's node types read as views of their kind: a `ScrollViewNode` (`import { type ScrollViewNode } from "@oxy.so/bloom-language"`, what `ScrollView(…)` returns) is a scroll view. A prop of it takes the `ScrollView { … }` a caller builds, it takes a scroll view's modifiers (`content.screenScroll("content")`), and it is emitted as `ScrollViewNode`. `ViewNode` and `AnyView` stay `View` (Mention: AccountInfoScreen, OperatedAccountSettingsScreen).
- The video player and its view, in AVKit's shape (`Bloom.Video`).
  - `@Observable final class VideoPlayer` has `init(url: URL)`, `isMuted`, `loops`, `play()`, `pause()`, `seek(to:)` and read-only `currentTime`, `duration` and `isPlaying`.
  - `Video(player:)` draws one, and `Video(url:poster:)` builds and owns one.
  - Modifiers: `.poster(_:)`, `.videoGravity(.fill | .fit)`, `.controls(.hidden | .automatic)`, `.muted()`, `.loops()` and `.autoplay()`. `.autoplay()` plays while the video is visible and pauses it off screen.
  - The runtime pools the decoders: one decodes at a time, and a player that starts takes the decoder from the one before.

### Changed

- Swift's key path kinds: the key path of a struct's stored `var` is a `WritableKeyPath<S, V>`, which fits wherever a `KeyPath<S, V>` is expected. A `let`'s, and a class field's, is a `KeyPath`, which reads only. `next[keyPath: key] = v` through a `KeyPath` is B0403 "cannot assign through `KeyPath<S, V>`: it is read-only". `+=` (and `-=`, `*=`) through a writable key path writes as on any place, emitted as `next = { ...next, [key]: next[key] + v }`. A struct's stored `let` is set once, when the struct is made: `next.id = 4` outside the struct's own `init` is B0403 "cannot assign to `id`: it is a `let`". **CheckResult:** `Ty::KeyPath(root, value, writable)` takes a third field, and `FieldDef.mutable` is new: `false` for a struct's `let`, `true` for every TS and record field.
- A Bloom app's generated `MainApplication` loads, on a background thread at start, the WebView cookie store React Native's HTTP clients read (~100 ms, which the first images waited on) and OkHttp's call path (~50 ms). The HTTP clients React Native makes share one `okhttp3.Cache` (OkHttp allows one per directory), and they keep OkHttp's 5 requests per host instead of 16.

### Deprecated

- `type X = T`: write Swift's `typealias X = T`. Each use warns (B0951) with the rewrite as its fix-it. `bloom fmt --fix` applies it, and so does the editor's quick fix.

### Performance

- Copy-on-write for a class's fields. A `private var` of an array or a `[String: V]` that its file writes in place is changed in place on TypeScript, one JS write each: `self.cache[k] = v`, `self.order.append(k)`, `self.seen += xs`. The theme engine's caches are this case. Reads that keep nothing stay in place (`self.cache[k]`, `.count`, a member without a closure, `==`). A read that escapes is a copy, and so are a loop over the field and a member that takes a closure. A value the field is set from that another name may hold is copied too. An `@Observable` class's fields still get a changed copy. In Node, 20,000 writes to a dictionary and an array field took 44 s rebuilt and 3 ms in place.

### Fixed

- A builder `if`'s `else` narrows where its test fails, as an `if` value's does: in a view body, `if item.origin == "server" { … } else { Text(item.draft.id) }` reads the TS discriminated union's other member (it was B0205 "has no field `draft`"). A read behind such a narrowing is a memo dependency through its narrowed name (`$[1] !== item`): the cache's test runs before the branch, and `item.draft.id` of a server item would throw. Mention: DraftsList.
- A caught error is TS's `Error` in the emitted TS, as Bloom's `Error` is everywhere else: `catch { isRetryable(error) }` with `func isRetryable(_ e: Error)` was refused by tsc, since a JS catch binding is `unknown`. The emit binds it as `const error = $error as Error` (a type only; the value is the thrown one, so `error.jsValue` and `as? JSError` read what was thrown).
- A private `Codable` struct's `T.self` is read above its declaration, as Swift reads a file's declarations in any order: `decode(ServerErrorBody.self)` in a function above `private struct ServerErrorBody: Codable` was B0205 "names nothing". The derived codec is declared with the file's functions (an exported one already was).
- A view's `@State var counts: [String: Int] = [:]` starts as `{}`. It was emitted as `useState(() => {})`, a function that returns nothing.
- The `else` of an `if` narrows as the `?:`'s other branch and an early return do: in `if x == none || x.isEmpty { … } else { use(x) }` (through `!`, parentheses and more `||` operands, and `else if`), `x` is present. Before, it stayed optional there and was B0201 (Mention's ProfileHoverCard, UserName).
- A dictionary or an array compared with an empty literal (`cache == [:]`) type-checks in TS. The literal's temp is now typed as the value it is compared with, not as TS's `{}`.
- Implicit `self` works in an `extension` of a type declared in another file of the module (or another module). `cycle` reads `self.cycle` and `isTwelve()` calls `self.isTwelve()`, with the members of the type and of its other files' extensions. Before, only the members the extension's own file declared resolved.
- A static tree is hoisted to a module constant only when every view or constant it names is the file's own and declared above it. A tree calling an imported view (`DetailSkeleton().ownScreen()`) is built where it is drawn. The import may not be there yet when the module loads, in an import cycle or under a `jest.mock` that leaves it out. Mention: SupervisedFeatureGate (privacyShowLikes).
- A type named across an import cycle of a module's files is one type, whatever order the files are read in. With `struct ToneDeltaPair { roleA: ColorRole }` in one file and `enum ColorRole` in another that builds a `ToneDeltaPair`, a third file was B0201 "expected `ColorRole`, found `ColorRole`": inside the cycle, `ColorRole` resolved to the language's `ColorRole` token set. A file read inside a cycle now sees its imports' types by name. An imported type is also one def however many imports bring it, so a module's checks no longer grow with its import graph: the theme engine's 12-file module checks cold in 0.53 s, where it took 3.3 s (release build).
- `Map(pairs)` and `Set(xs)` from `"js"` are `new Map(pairs)` and `new Set(xs)`, as `Date(x)` already was: emitted without `new` they threw "Constructor Map requires 'new'" at run time (Mention's lists/[id]/edit). The typed arrays, the observers, `File`, `FileReader`, `DOMParser`, `Event`, `Proxy`, `WeakRef`, the remaining `Error` kinds and the other built-ins that only `new` makes are constructed too. `String(x)`, `Number(x)` and the other converting functions stay calls.
- A call that returns `Never` (`fatal(…)`, or any `func … -> Never`) ends a path as `return` and `throw` do: as a function's or closure's last statement, in a `guard`'s `else`, and in each `catch` of a `do` that ends a function, so `do { return try f() } catch { if retry { return 0 }; fatal("…") }` needs no value after it. Before, only a call named `fatalError` did, and a `do`/`catch` ending in `fatal(…)` was B0201 "this block gives no value".
- `c ? name : d ? "s" : none` of a `String?` `name` is `String?`, not `String??`: two optional branches of one `T?` join to `T?`, as Swift's do, so `p ?? ""` is a `String` (Mention's UserName).
- `x?.0` is optional chaining to a tuple's member, as Swift's is (`location?.coordinates?.0`, JS's `?.[0]`). The lexer read `?.0` as `?` then `.0` (B0214), and `bloom fmt` refused it. A `?` with a space before it stays the ternary's (`c ? .5 : 1`). Mention: PostLocation.
- An absent `View?` handed to a TS prop crosses as `undefined` again, as every Bloom optional does, so an unset prop stays unset (`'k' in props`, and a default prop applies). Only a function's result crosses as `null`: its expression body, a `return`, its last line, or a function value's wrapper. A render callback's `ReactElement | null` takes that. Before, every absent view crossed as `null` (Mention: MediaGrid and VideosGrid's `listHeaderComponent`).
- A `View?` fits where TS takes a React element that may be nothing, as Swift's `Optional<View>` is a view: a TS render callback's `ReactElement | null` result, a `ReactNode` prop, and a `VirtualList`'s row (`if item == "tabs" { stickyTabs } else { nativeContent }` of optional views was B0201 "expected `View`, found `View?`"). An absent view crosses as `null`, which both TS types take (it was `undefined`, which `ReactElement | null` refuses). Mention: ProfileShell.
- A path import of a file of the same module that renames a name (`import { ListCard as ListCardComponent, type ListCardData } from "@/components/ListCard"`) keeps the renamed names, imported from the `.bloom` file itself, and drops the rest, which are in scope already. It was read as a TS import, which hid the module's own `ListCardData` (B0602, then B0204).
- A path import of one of the importing module's own files (`import { type ListCardData } from "@/components/ListCard"`, which the codemod keeps from before `ListCard.tsx` was Bloom) no longer hides that file's declarations behind a TS import (B0204 "cannot find type"). It is dropped with a warning (B0901), since a module's files see each other's names. An import that renames a name is kept (Mention: lists, marketplace, SuggestedFeedsInterstitial).
- A TS promise is covariant, as TS's is: a closure returning `Promise<Unit>` (`openExternal(url)`) fits TS's `(url: string) => Promise<unknown>`. It was B0201 (Mention's useOpenInAllo).
- `s.contains(try! Regex("…"))` is the standard library's `contains(_ regex: Regex)`, as `s.contains(regex)` of a `Regex` name already was: through `try`, `try!` and `try?` the regex was not seen, so the string's own `contains(String)` took the call (B0201).
- One `try` (or `try!`, `try?`) covers the whole expression to its right, as the spec says and Swift does: `try g(a) + h(b)`, `try ok() ? a() : b()` and `try g(a) == h(a)` mark every call in them. Before, a throwing call right of the first operand was B0223. `try? f() ?? x` is Swift's `try? (f() ?? x)`; of an `f()` that is never `none` the `??` never falls back, which is B0225, a warning whose fix is `(try? f()) ?? x`. Migrated code that meant the fallback of the `try?` writes the parentheses.
- A TS component that draws nothing, such as expo-router's `function Redirect(props: RedirectProps): null`, is now drawn as an element (`$jsx(Redirect, { href })`). It was called as a function, `Redirect({ href })`, which ran its hooks inside the caller's render ("Rendered more hooks", "Invalid hook call") and broke string, memo and class components standing in for it. A PascalCase function of one props object returning `null`, or an element or `null`/`undefined`, is a component. Mention: mention.bloom.
- `(typeof C)[number]` of an `as const` list of strings is their literal union, as tsc reads it (`type MembershipBenefit = (typeof MEMBERSHIP_BENEFITS)[number]`), so it keys a record of exactly those fields: `benefitLabels[benefit]` was B0601. An `as const` list written in a `.ts` source (not only a declared `readonly [...]`) is that tuple too.
- A TS interface's fields are its whole `extends` chain's, as tsc reads them: `minDate` of `DatePickerProps extends PickerBaseProps extends CalendarConstraintProps` (Bloom's date picker) was B0205 "has no field", since only one base up was read.
- A closure parameter whose type a TS generic leaves to TS to infer is a TS value, read as TS reads it: `useTrendsStore(useShallow { state in ({ trends: state.trends }) })` was B0205 "`_` has no member `trends`" (zustand's `useShallow<S, U>`). Only a TS generic's type variables read this way; a Bloom generic's unsolved one stays an error. A spread TS list's items are TS's items (`[..stats.columns]`). Mention: TrendsWidget, InsightsDashboard, lists/[id]/edit and three more.
- A TS parameter typed as an intersection of object types (`request: Req & { signal?: AbortSignal }`) is one record of both members' fields. A labelled call's arguments, and the literals in them, are now checked against each field's type. Before, the first element of a list literal typed the whole list, which gave B0205 "no field `color`".
- A TS type that names a `.bloom` module's own type is now that Bloom type, not `Foreign`. This covers a TS hook that imports `type ZzMenuActions` from `./Menu.bloom` through its `.d.bloom.ts`. The hook's `(title: string) => ZzMenuActions` then fits a Bloom parameter `((String) -> ZzMenuActions)?`. Mention: useTrendItemMenu's `WidgetItemMenuActions` handed to TrendItemRow.
- `none` crossing into a TS slot typed `T | null` that does not allow `undefined` is now `null`, since the TS side may test `=== null`. That covers a TS function's argument (`open(none)` is `open(null)`, an optional `x` is `x ?? null`) and a TS object type's field (`{ media: null }`). Where TS allows `undefined` (`?:`, `| undefined`, `| void`), `none` stays `undefined`, or the optional field is left out. Main's interop ruling, repro from lang-mention-18. **IR:** `ParamTy.null`, `FieldDef.null`.
- A TS `T | undefined` whose `T` may be `undefined` already (`c ? undefined : server`, with `server?: ReturnType<typeof read>` and `read` returning `{ title } | undefined`) crosses in as one optional, `{…}?`, not an optional of an optional, so `p.server?.title ?? "fallback"` checks. It was B0201 "`{…}?` may be `none`" (Mention: ChannelScreen, `profileSEOPolicy(…).server`).
- A TS hook's inferred result keeps an optional parameter's `undefined`. In `useM18(onPress?: () => void, href?: string)`, `onPress ?? (href ? f : undefined)` is now `(() -> Unit)?`, not `() -> Unit`. A guard on it (`press ? "link" : none`) checks again instead of B0201. Mention: SuggestedProfileCard (useResolvedProfileIdentity).
- A conditional given to a TS component's prop is TS's to check branch by branch, as each branch given alone is: `onLayout: IS_WEB ? none : { event in … event.nativeEvent … }` types `event` from TS (it was `_`, B0205), and `header: drawing ? Text(…) : routeHeader` of a `View?` crosses each branch as an element where the prop takes a `ReactNode` (it was B0201 "expected `View`, found `View?`"). Mention: ProfileShell.
- A list of a foreign union whose first member is in parentheses, such as `[Tab]` with `Tab = Foreign<"(typeof NAMES)[number] | 'shop'">`, now emits `readonly ((typeof NAMES)[number] | 'shop')[]`. It emitted `readonly (typeof NAMES)[number] | 'shop'[]`, which Babel refuses ("'readonly' type modifier is only permitted on array and tuple literal types") and which means something else to tsc. A `keyof`/`typeof` operand is wrapped too (Mention: Profile/types' `ProfileTab`, 9 suites).
- A view that uses a view declared below it no longer throws "ZzInner is not a function" when its module loads. This covers a TS component's trailing content, `Activity(mode: "visible") { ZzInner() }`. A static tree that calls a view or function by name is built once at module scope only when that name is declared before it. Mention: RightBar.bloom.
- A function value that gives a view, handed by name to a TS component's callback prop Bloom cannot type (React Native's `FlatList` `renderItem: renderRow`, a member `func` or a `let` closure), crosses with each view it gives as an element, as a closure literal's does. React drew the Bloom node and failed with "Objects are not valid as a React child".
- A generic call in another file or module now imports the conformance witness it passes. `titleOf(post)` with `func titleOf<T: Titled>` emitted `titleOf(post, Post$$Titled)` with no import of `Post$$Titled`, which is a `ReferenceError` at run time. A module's conformances are now offered and declared with its other names.

## 1.9.0

### Added

- `bloom build android` writes and drives its own Gradle project (no Expo prebuild, CLI or modules): the manifest from `Package.bloom`'s new `app: App(…)` (id, version, permissions, icon, splash, deep-link schemes), signing from a local keystore under `~/.bloom/keystores/`, React Native core (Fabric, Hermes), the React Native libraries it autolinks itself, and Metro driven by `bloom` (`bloom-metro.js`). `--with-expo` keeps the Expo path; `--generate` writes the project for Android Studio and stops.
- `extern native "Name" { … }` declares a Bloom native module's interface once; `bloom` generates React Native's TurboModule spec (the Kotlin side is checked against it) and a lazy bridge. `.native("Name", kotlin:, swift:)` targets in `Package.bloom`.
- The standard library's `KeyValueStore`, `SecureStore` and `FileStore` keep their values in Bloom's native storage module on Android (`BloomStorage`: SQLite, a Keystore-held AES-GCM key, the app's files), behind the same interface. (Its code already shipped in 1.8.0, whose notes left it out.)
- The Bloom router: in a Bloom build (`bloom build android`), `NavigationStack` is Bloom's own navigator (`stdlib/Bloom/router.ts`) instead of expo-router. Each route is a native screen of react-native-screens' stack, `sheets:` routes are the platform's form sheet, `tabs:` are Bloom's swipe pager under `BottomBar`, Android's back pops the route in front, and the manifest's schemes open the route their path names. The route table is written into the entry from the app's `Routable` enum: no file routes, no expo-router, and no shims for `expo-linking`, `expo-constants`, `expo-splash-screen` or `expo/dom`. The web and `--with-expo` keep expo-router's file routes (now through `routing-expo.ts`).
- Compose islands (ADR 0003). A module marked `.module("FeedIsland", native: .island)` in `Package.bloom` is also compiled to Kotlin + Jetpack Compose. `bloom build android` then writes the Gradle library `:bloom-islands`, and the app links it like Bloom's native modules. It holds the islands' Kotlin (from the native backend, `bloom-native`), Bloom's Kotlin runtime, a generated `IslandRegistry` and `BloomIslandPackage`, whose `BloomIsland` view draws an island by name (`island`) from its props (`props`, JSON) and sends its intents back as `onIslandEvent` (`{ name, payload }`). Compose (1.12.1, its compiler plugin) and coroutines (1.10.2) come in that library only.
- `bloom init --adopt`: an existing Expo app becomes a Bloom package. It writes `Package.bloom`
  from the app's `package.json` and app config (`app: App(…)` with the id, version, build, name,
  schemes, icon, splash, permissions and `reactNativeFromSource:`; `adopt: Expo(entry:)`), and
  keeps the app config plugins' native config as an override layer in `Native/android/` (the
  manifest entries, strings, colours and Gradle properties `bloom` does not generate, and
  `expo-build-properties`' ProGuard rules), read once from Expo's own introspection.
- Hybrid builds: `bloom build android` builds an adopted app. Its JS stays where its package
  manager installed it and bundles over its own Metro config (with its tsconfig path aliases);
  `bloom` generates and drives the Gradle project. The Expo packages listed in `stopgaps:`
  (`.expo("expo-image", until: "BloomUI.Image")`) are linked through Expo Modules autolinking,
  limited to them and the Expo modules they depend on, with Expo's lifecycle wrappers in the
  generated application and activity. Every other Expo module is left out, and an import of one
  fails the bundle naming the line to add, so the Expo surface that remains is the list in
  `Package.bloom`. The override layer merges over the generated manifest, resources, Gradle
  properties and ProGuard rules, and `Native/android/app.gradle` is applied to the app module.
- `App(reactNativeFromSource: true)`: React Native's Android libraries built from the installed
  `react-native` (its patches included).
- A Bloom build answers `expo-splash-screen` with a shim: its splash is the manifest's.
- `extern native` declares native views: a function that returns `View` is a Fabric component,
  its parameters the props (strings, numbers, booleans, unions of strings, arrays and optionals of
  them) and its `on…` closures the events, with a record of the event's fields. `bloom build
  android` writes its component spec, links it as a Fabric component and registers its
  component descriptor; the bridge draws it as an embedded view.
- The standard library's native image view, `BloomImage` (`stdlib/Bloom/Image.bloom`, Kotlin over
  React Native's image pipeline): memory and disk caches, decoding at the view's size,
  `contentFit`, cross-fades, placeholders, cache policies, recycling keys, tint and blur.
  `ImageCache.prefetch`, `ImageCache.size(of:)` and `ImageCache.clear` reach its cache.
- A Bloom build holds its launch splash until the app's first content appears, as an Expo build does with expo-splash-screen. The window draws no frame of the loading app, so the JS bundle and the first screen get the threads those frames took. On Mention's hybrid build this brought startup to the Expo build's or below: JS `main`, the first feed row and the first feed image. The standard library's `Splash` (`preventAutoHide()`, `hide()`, over the new native module `BloomSplash`) keeps the splash up until the app hides it. An adopted app's `expo-splash-screen` calls reach it through the hybrid build's shim.
- `bloom build android --store`: a store release, the signed app bundle (`<Name>.aab`) and one
  APK per ABI (`<Name>-<abi>.apk`, no universal APK), React Native's four ABIs unless
  `BLOOM_ANDROID_ABIS` names others. With `BLOOM_ANDROID_CERT_SHA256` set, every artifact must
  carry that signing certificate or the build fails.
- A hybrid build applies Google's services plugin when the overrides hold a
  `google-services.json` (the app's Firebase config, for FCM), as Expo's prebuild does.
- `bloom_lang::backend` (ADR 0003, from #1067): the checked program for the native backends, read-only. `backend::checked(source, filename, options)` parses, lowers and checks a file as `compile` does and returns the lowered tree and the checker's `CheckResult` (each expression's type and what each call, field, name, `await` and `try` resolved to), instead of emitting TypeScript. `compile`, `check` and `backend::checked` now share one front end (`check_source`), so a backend reads exactly what the TypeScript emitter reads and reports exactly its diagnostics.
- Swift's `break` and `continue` in `for` and `while` (2.0), with named loops: `outer: for row in grid { … break outer … }`. An unnamed `break` in a `switch` case leaves the `switch`, as Swift's does (its `if` chain takes a label). Outside a loop, inside a closure whose loop is outside it, or with a name no loop around it has, either is B0219. They were read as names (B0202 "cannot find `continue`", lang-mention-11's loop-continue: Mention's MediaGrid, VideosGrid, SuggestedUsers). The formatter keeps them.
- **A TS value callable beside its members is typed:** an object type with call signatures and members (zustand 5's store hook, `UseBoundStore<S>`: `(): S`, `<U>(selector: (state: S) => U): U`, `getState(): S`) keeps each signature, as a Swift value with `callAsFunction` overloads: a call takes the first signature its arguments fit, generic ones instantiated, so `useTrendsStore { s in s.trends }` is `[Trend]`, a Bloom list with Swift's members (`enumerated()`, `isEmpty`), and `useTrendsStore.getState()` stays a member. It was `Foreign`, and a Swift list method on its result B0601 (mention13 foreign-enumerated). A generic TS alias of an object type (`type UseBoundStore<S> = { … }`) is mapped with its arguments, and a type argument the module exports is named `import("…").Name` in the emitted TS.
- A closure may capture, read and write a function's own `var`, as Swift's does (a closure's or a handler's too): `var handlers: [String: () -> Unit] = [:]; let add = { tag in handlers[tag] = … }` records into the table, and the function reads every write once the closure ran (Mention's PostMenu). A write is a new value, as any `var` write is. A `var` of a view's render or of a hook function stays B0402: their closures are cached across renders.
- Bloom 2.0, from the Mention corpus (phase D):
  - a closure that returns nothing, or one that awaits, fits TS's `() => Promise<void> | void`;
  - `c ? s : opt?.x` joins to the optional;
  - a TS literal union compares with a `String`;
  - a token modifier whose TS value takes `undefined` (`.tint(c ? "success" : none)`) takes `none`, from the new generated `noneModifiers` table;
  - a module constant's record literal keeps its string literals' types (emitted `as const`);
  - TanStack Query's data type flows through a generic binding module (`useQuery<T>`). (Its code already shipped in 1.8.0, whose notes left it out.)
- A thrown JS `Error` is the standard library's `JSError` (`name`, `message`, `stack`): `error as? JSError` and `catch let e as JSError`.
- `error.jsValue: JSONValue?`, the thrown value itself, with lenient `JSONValue` reads: `value["key"]` / `value[i]` (an object's own member, an array's element, `none` at a missing key, a value of another type or `null`) and `.string`, `.number`, `.int`, `.bool`, `.array`, `.object` (`none` on a mismatch). `error.jsValue?["response"]?["data"]?["error"]?.string` reads an Axios error's server message and never throws (mention11 http-error-shape). `CheckResult.json_reads` marks the subscripts.
- Swift's `===` / `!==`: the same object, for class instances, TS objects and errors (JS's `===`); on a value type it is B0210. `BinaryOp::Identical` / `NotIdentical` in the AST.
- The standard library's formatting takes Swift's `FormatStyle` shapes over Intl, each writing exactly what the TS it replaces writes (tested against Intl in English, Spanish, Japanese and Arabic):
  - `Double.formatted(fractionDigits: 0...3, locale:)`: JS's `toLocaleString()` is `0...3`, `{ maximumFractionDigits: n }` is `0...n`. `formatted(digits:)` stays, and `formatted(fractionDigits: n)` stays JS's `toFixed(n)`.
  - `Double.formatted(currency: "USD", locale:)` and `Int.formatted(currency:locale:)`: Intl's currency style.
  - `Date.formatted(.dateTime.month(.abbreviated).day(), locale:, timeZone:)`, field by field (`year`, `month`, `day`, `weekday`, `hour`, `minute`, `second`, each in Swift's styles), and `Date.formatted(date: .abbreviated, time: .shortened, locale:, timeZone:)`. `locale` and `timeZone` default to the device's.
  - **Breaking (pre-1.0):** `DateFormat` is now a struct, Swift's `FormatStyle`. `.relative`, `.abbreviated` and `.iso8601` read as before. `.dateTime(.medium, .short)` is now `formatted(date: .abbreviated, time: .shortened)`, `DateStyle` takes Swift's names (`numeric`, `abbreviated`, `long`, `complete`), and `TimeStyle` is new. `formatted()` with no arguments is Swift's `.dateTime`: the numeric date and the time.
- A range `a...b` where a `ClosedRange` is expected is that value (`ClosedRange<Bound>`, in the standard library), and an implicit member chain (`.dateTime.month(.abbreviated)` where a `DateFormat` is expected) starts from the expected type's static member, as Swift's does. An implicit member also reads a struct's static members (`.relative`).
- Bloom 2.0's generic views: `struct ProfileGridList<T: ProfileGridEntry>: View` (or `where T: P`) compiles to one `view()` fiber whose body is generic, with `ProfileGridListProps<T extends ProfileGridEntry>` in the `.d.bloom.ts`. A type parameter bounded by a shape (a struct, a record type or a TS interface) is TS's `T extends Shape`: read directly, with no witness, and checked at the call site (B0232); a protocol bound passes its witness as a prop. A data struct's type parameters take no constraints (B0106). (Its code already shipped in 1.8.0, whose notes left it out.)
- A hook function's state is `@State var x = v` at the top of its body, as a view's `@State` is: one `useState`, read as `x`, written as `x = …` (or `x += 1`, a functional update) in its closures, and `$x` its binding (a `@Binding` view writes it). The setter never surfaces as a value (no `Foreign<Dispatch>`). Written in the body itself it is B0401; in a branch, a loop, a closure or a function that is not a hook it is B0420. The formatter keeps it.
- What is expected reaches into a closure called at once and a generic method's result, as Swift's type checking does: `let all: [Item] = { if … { return a.map { … } }; return b.map { u in ({ id: u, uri: u }) } }()` checks each `return` against `[Item]`, and the record literals in `map`'s closure are `Item`s, a defaulted field left out. It was typed from the first `return` (B0201, Mention's FeedCard). Swift's closure signature writes the result type by hand: `{ () -> [Item] in … }`, `{ (n: Int) -> Int in n * 2 }`, and the formatter keeps it. Only a declared type (an annotation, a parameter's, a modifier's) reaches a generic method's result, never one inferred from a sibling: `[{ kind: "header", … }, ..xs.map { … ({ kind: "item", …, item }) }]` with no context is typed as before (explore/trending). A record a closure gives, its result type not written, takes an expected type with extra fields, as TS checks no excess property on a callback's result (`let avatars: [AvatarGroupItem] = useMemo({ xs.map { m in ({ id, color }) } }, deps)`, Feed/PostItem); a literal written where the type is declared is still checked for them.
- Swift's overloading by argument labels: free functions, and one type's static functions and methods, may share a name when their labels differ (`describe(count:)` beside `describe(name:)`, `formatted(digits:)` beside `formatted(currency:)`). A call takes the overload its labels fit (a default may be left out; the one leaving out fewest wins); none fitting, or two fitting equally, is B0207 listing the overloads. Same labels stay B0217 (overloads differ by labels, not types), and an overloaded name read without a call is B0202. Each overload is emitted named by its labels (`describe$0$count`); a name declared once keeps its name. Overloads are declared in one file of a module.
- `x as? Tab` with `Tab` a string literal union is `x` when it is one of `Tab`'s values and `none` otherwise, a membership test that reads `x` once. `x as! Tab` is the `Tab` itself: a dev build traps (`TypeError`) when it is not one, and a release build is TS's plain `as`. This is the form for TS's `as Tab` casts.
- A module constant's list of string literals keeps their union (`let TABS = ["videos", "following"]` is `["videos" | "following"]`, emitted `as const`), as TS's `as const` tab lists do.
- `x.formatted(fractionDigits: n)` on an `Int` or a `Float` is JS's `x.toFixed(n)`: exactly `n` decimals, never localized (`formatted(digits:)` stays the localized one).
- `struct X: MenuActions` and `struct X: MenuContent` (2.0): a menu's actions and content, conforming as a view conforms to `View`. `MenuActions`'s `body` is the tag → action table (`[String: () -> Unit]`), emitted `actions(function X(props) { …; return { tag: action } })`, and given as `Menu(…) { … }.actions(X(…))`. `MenuContent`'s `body` is the rows, emitted `menu(function X(props) { …; return rows })`, and given as a `Menu`'s child. Stored `let`s are the props, members may call hooks, and neither has a memo cache or takes a view's modifiers. The declarations are `(props) => MenuActionsView` / `MenuContentView`.
- A file-scope `private var x: T = v` (2.0): the file's own mutable value, emitted as a JS module `let`, which any of its functions, closures and effects may read and write (Mention's ChannelInfoDialog, FediverseInfoDialog and ActionMenu registry callbacks). It is no dependency and no state. `var` and `public var` at file scope stay B0106.
- Swift's optional call `f?()` calls `f` when it is present, as `f?.()` does (it was read as `f?`, an early return, then a call).
- **`sorted()`, `min()` and `max()` for `Comparable` elements**, Swift's: a list of numbers, strings or dates in its natural order, beside `sorted(by:)`, `min(by:)` and `max(by:)`. Another element type is B0201 with the `by:` form as the fix. `CheckResult.natural_orders`.
- Swift's protocol composition in a constraint: `where T: P & Q` (as `<T: P & Q>` already was), and a module's `type PQ = P & Q` named in one (`<T: PQ>`, `where T: PQ`), each one constraint per protocol, with a witness each. A composition is not a value's type (B0232); `any P & Q` and an imported composition alias are deferred (ADR 0002).
- Swift's ranges: `a..<b` and `a...b`, collections of `Int`s (`[Int]` to the checker), binding
  below `+` and above the comparisons. `for i in 0..<n` is a counting loop, and
  `(0..<n).map { … }`, a builder's `for i in 0..<n` and `Array(0..<n)` are each one
  `Array.from({ length })`; no range builds an array it does not return. `Array(xs)` and
  `Array(set)` copy a collection. `bloom fmt` writes ranges with no spaces.
- A list or record literal is checked against its context, as Swift checks one: each element and each ternary branch against the expected type, never against its sibling's (lang-mention-10's record-context: Mention's BoostScreen, CaptureReview). A spec object parameter is now an expected type: `.accessibilityValue(c ? { text } : { min, max, now })` types both branches by `accessibilityValue`'s keys, where the first branch had typed the second (B0205).
- Typed object kinds in the spec (`objects.<name>.fields`: each key's type, `?` when it may be left out), and a parameter `[name]`, a list of one. `Dialog().buttons(…)` takes `[dialogButton]` (`label`, `color?` a `dialogActionColor` token, `onPress?`, `disabled?`, `loading?`, `shouldCloseOnPress?`, `initialFocus?`, `testID?`, Bloom's `DialogAction`), so a button without `onPress` is no longer B0206 for being unlike the first, a button without `label` is, and a key it does not take is B0205.
- **`Regex` in Swift's shape**, the one type: `try Regex("^\\d+$")` (throws a `RegexError` on an invalid pattern), `s.wholeMatch(of:)`, `s.firstMatch(of:)`, `s.matches(of:)`, `s.contains(r)`, `s.replacing(r, with:)` and `s.split(separator: r)`, beside `Regex(pattern:flags:)` and its methods. A group that did not take part in a match is `none` (`group(n)`, JS's `undefined`), where it was `""`; `RegexMatch.groups` is `[String?]`. Runtime tests compare each with JS's `RegExp`.
- **A struct's `init` in an extension** (`extension Regex { init(_ pattern: String) throws { … } }`) is called by its labels, beside the memberwise one, as Swift keeps both; its body gives the value it makes, as a built-in type's does.
- **Swift's slices:** `suffix(_:)` and `dropLast(_:)` on lists, `dropFirst()`/`dropLast()` dropping one, and `dropFirst(_:)`/`dropLast(_:)` on `String` (user-perceived characters, as its `prefix`/`suffix`). Past either end they give what there is and a count below zero takes or drops none, never JS `slice`'s negative-index reading (the codemod writes `slice(-n)` as `suffix(n)`). A list's `dropFirst(n)` clamps a negative `n` likewise.
- A TS discriminated union of object types (`{ kind: "sources"; … } | { kind: "lane"; … }`) is typed, not `Foreign`: a `match`/`switch` on its tag is exhaustive over the members' tags (B0301 names a missing one), and each arm reads its member's own fields (`rows.sources`, a Bloom list), as an `if rows.kind == "sources"` block and the rest after an early-returning `!=` do. It was B0601 (Mention's PostMenu `submenuRows`). The emitted tests are on the tag, which TS narrows the same way. A field every member has with one type is the union's too (`block.domain`, read without narrowing), and a member chain narrows on its tag as a name does (`item.media.mode == "override" ? item.media.media : none`).
- An element of a TS value Bloom does not map (`patch[key] = "show"`, a `Partial<Record<K, V>>`) is written in place as TS writes it, and `{}` where such a TS object type is expected is the empty object, not an empty closure.
- **`await Task.cancellation`:** in a `.task`, it returns once the task is cancelled (its id changes, the view leaves), so a setup's teardown is a `defer` before it and runs exactly when React's effect cleanup did: `.task(id: room) { let s = socket.join(room); defer { socket.leave(s) }; await Task.cancellation }`. A `defer` with nothing awaited after it still runs when the body returns, as spec 8 says; migrated effects whose cleanup ran at once (polling stopped, a debounce cleared, a socket left right after joining) take this form (mention15 task-defer-runs-at-once).
- **A `.task`'s work takes its cancellation:** a Bloom call in a `.task` that takes `cancellation: TaskSignal?` and is given none takes `Task.signal` (`sleep(for:)`, `HTTPClient`'s calls), as Swift's child work is cancelled with its task: a superseded debounce (`.task(id: query) { try? await sleep(for: .milliseconds(300)); search(query) }`) stops waiting. `CheckResult.implicit_signals`.
- **Implicit static functions:** `.milliseconds(300)` where a `Duration` is expected calls `Duration.milliseconds(300)`, as Swift's implicit member expression reads a static function giving the type (it was B0205, "a struct, with no `milliseconds`").
- `@Transparent` structs (Rust's `#[repr(transparent)]`): a struct with exactly one stored `let` is that field at run time, and a type of its own to the checker. Its TS type is the field's (`export type UserID = string`), `UserID(raw: v)` is `v`, `id.raw` is `id`, `==` compares the field and a derived `Codable` is the field's codec. B0106 for none or a second stored property, a `var`, or the attribute on anything but a struct. `CheckResult.transparent` names them for the native backends (a Kotlin `@JvmInline value class`, a Swift struct). Spec 4.4.
- `UniqueID`, the standard library's identity: `@State private var id = UniqueID()` (a view's, or a hook function's `@State var`) is one `const id = useId()`, never set (B0403), read as `id.string`. `UniqueID()` anywhere else is B0420 (`CheckResult.unique_ids`).
- **`struct X: ViewModifier`**, SwiftUI's: `func body(content: Content) -> some View` wraps the view `.modifier(X(…))` is applied to, with a view's members (props, `@State`, `@Environment`, hook `let`s). A stateless one is called in place (`X({ … })(view)`), rows included; one that keeps state is called once per render at the top of the view applying it, so its state is that view's, and its result is the screen's root: `content` keeps its `.title`, and a gated state hides the header with `.header(false)` (Mention's `SupervisedFeatureGate`). B0421: `X(…)` outside `.modifier(…)`; B0422: a stateful one in a closure, a `for` row or a member, or reading a body-local name. Spec 7.2b. **IR (additive):** `ViewKind::Modifier`, `ViewDecl.content`, `CheckResult.view_modifiers`.
- **A view's `static let` read qualified:** `struct Card: View { static let fallback = "Untitled" }` is the type's constant (`Card$$fallback`), so `Card.fallback` reads it in the view and outside it, as Swift's static does (it was B0205); the body still reads `fallback` unqualified.
- Swift's trailing row for a `VirtualList`, as SwiftUI's `List(data) { item in … }`: `VirtualList(posts) { post in … }` is handed each item, and `VirtualList(posts.enumerated()) { i, post in … }` its index and item, with no pairs built. It is emitted as one row function that reads FlashList's `{ item, index }` (`({ item: post, index: i }) => …`), hoisted to module scope when it reads nothing of the view, so the list's `renderItem` keeps its identity. A row closure passed as the argument, a function value and TS's `renderItem` keep FlashList's `{ item, index }`. A trailing row with the wrong number of parameters is B0503.
- `@Model` records persist in a `bloom build` without Expo: BloomData's persister runs over Bloom's
  native storage module (`BloomStorage`'s new `sql…` functions, Android's own SQLite with WAL and
  compiled statements), with no `expo-sqlite`. `--with-expo` keeps expo-sqlite.
- Module events in `extern native`: `func onStatus(_ listener: ({ player: Int, status: String }) -> Void) -> () -> Void` is an event the native module sends. The spec declares it as codegen's `EventEmitter`, so the Java spec has `emitOnStatus(ReadableMap)`, and the bridge adds the listener and returns what removes it.
- The Bloom video player: `extern native "BloomVideo"` (`stdlib/Bloom/Video.bloom`) in Kotlin over androidx media3, and a Bloom build's `expo-video`, a shim over it with expo-video's API (`useVideoPlayer`, `createVideoPlayer`, `VideoView`, the player's properties and events), so an app's call sites need no edits. The `expo` shim gains `useEvent` and `useEventListener`.
- A native module's `android/dependencies.gradle` is linked into its Gradle library.

### Changed

- The Bloom router draws each route with the language's screen host (`@oxy.so/bloom-language/screen-host`): a route's `.title()`, `.toolbar()`, `.header()`, `.footer()` and `.sheet()` are its Bloom `Screen`'s chrome, as under expo-router's `screen()`, and a pushed route's header offers Back. It needs the `@oxy.so/bloom-language` release that ships the subpath.
- The standard library's `Date` is a plain JS `Date` (zero cost), no longer a `{ timeIntervalSince1970 }` struct. It crosses the TS boundary as a JS `Date` in both directions, as Swift's `Date` bridges to `NSDate`: a TS function's `Date` parameter takes it and a TS `Date` result is one (lang-mention-11, about 12 corpus files).
  - Swift's API: `Date()`, `Date.now`, `Date(timeIntervalSince1970:)`, `Date(millisecondsSince1970:)`, `try? Date(text, strategy: .iso8601)` (JS's `Date.parse`; throws a `DateParseError`), `.timeIntervalSince1970`, `addingTimeInterval(_:)`, `timeIntervalSince(_:)`, and `date + seconds` / `date - seconds`, besides `formatted(…)`.
  - Two `Date`s are `==` at the same instant (a struct holding one compares it so), and they compare with `<`.
  - A built-in type's `init`s are told apart by their labels (`Date$$init$timeIntervalSince1970`), and each body gives the value it makes.
  - A `"js"` import of `Date` no longer shadows the standard library's.
- A function type keeps `throws` (beside `async`), as Swift's does: `(String) throws -> Int` is a type of its own in the checker and the IR (`FnTy.throws` read from a written type; AST `TypeKind::Fn.throws`). A value of a throwing type is called with `try`; a function that does not throw fits a throwing type, and a throwing one where a non-throwing one is expected is B0201 (TS callbacks excepted). A closure whose `try` nothing in it catches throws where a throwing type, or none, is expected. The standard library's list methods rethrow (`try xs.map(parse)`). `Codec.decode` is `(JSONValue, String) throws -> T` and `JSON.decode(_:from:)` throws (it already needed `try` in practice). The formatter writes Swift's spelling, `(A) async throws -> R`.
- A list of TS values fits a typed list (`[Foreign]` where `[Account]` is expected), and a function whose parameter is typed fits where TS passes it a TS value (`bans.map(renderBan)`); both are checked by `satisfies`, as a single TS value is.
- A `[View]` is a child: a conditional's branch (`c ? Text(…) : xs.map(f)`), a node's children argument, `Embed`'s value (`toElement(…)`), and a builder's last line, spread as its parent's children (`HStack(title, ...rows)`).
- A list of TS values, an optional list (`c ? rows : none`) and a list literal line are children too.
- A TS indexed access type (`FeedPostSlice['socialContext']`) is the member it names, so its fields are typed; an optional member's parts are named through `NonNullable<…>`.
- `x ?? e` whose two sides both fit what is expected is that type (`[Author]? ?? []` where `[Person]` is taken).
- String literals given for a generic parameter are read after the call's typed arguments, so `T` is a TS literal union rather than `String` (`choices(["a", "b"], chosen, onChoose)`).
- A TS value compared with a number or a string is one (`item.pokeCount > 1`, `page.page < page.totalPages`), as are a TS value beside an `Int` (`2 * Math.PI`) and a negated one (`-event.translationY`); each is checked by `satisfies number` (or `string`).
- `a || b` of two optionals that are not `Bool`s is an optional (`user.username || user.handle` is a `String?`), where it was refused as `String?` given for `String`; a chain that ends in a present value is present, through parentheses and branches.
- A hook given directly as an argument of a view member's call is a view member's hook (`let account = useProfileAccount(useRoutedProfileUsername())`), where it was B0420.
- A hook in a ternary's branch or on the right of `&&`, `||` or `??` is B0420 even as a view member's value: it runs on only some renders. It used to pass when it was the member's first call.
- A TS `view()` of the embedded language is called with its props (`Badge({ label: "a" })`) where it was mounted as a React component, which put a node where React takes an element.
- A Bloom view in an optional React-element prop (`footer: bare ? none : Text("foot")`) and in a prop of a TS component whose props Bloom cannot read (Bloom's `Screen(header:)`) crosses as `toElement(…)`; a declaration's `import("./types.js").T` names that module's type.
- A `struct X: Screen` (or `Layout`) outside the app's router folder is its file's named export, not the default export only a route has.
- A presence test in parentheses narrows as one without (`(room.status != none) ? room.status : "scheduled"`).
- `String(localized:)` and `Text("key")` in a view read the locale through `useLocalization()` and are memoised on it, so `Locale.prefer` re-draws a mounted view in the new language.
- A plural lookup with a count of 0 takes the catalog's `zero` form where it has one, in every language (i18next's `_zero`), before the CLDR category.
- An UpperCamel arrow in a `.tsx` (`const List = (props: ListProps) => …`) is a component, and so is its `memo(List, eq)`: mounted with `$jsx`, where it was called as a function and drew nothing.
- A stateless `struct X: View` whose body is one node is drawn in its caller's tree, with no component (fiber) of its own: it holds no `@State`, environment, `let` member, method, effect, comparator or observed model, and its body is one chain with no `.task`/`.onChange` and no `.id()` of its own. It is emitted as `inlineView(function X(props) { return …; })` (no memo cache: the caller's caches the call), keeps a view's semantics (modifiers on it apply around its body, its `.id()` is its key), and needs `@oxy.so/bloom-language` with `inlineView`. Measured with the cost harness on Mention's PostErrorBoundary, a struct around Bloom's `ErrorBoundary` in a feed row: 1 fiber, 1 hook slot and 3 context reads fewer per row than as a `view()`, and the same as TS's boundary class (`test/bloom.cost.test.tsx`). Golden `emit/inline_view`.
- `Int` is a 64-bit signed integer, Swift's (ADR 0003's native backends compile it to Kotlin's `Long` and Swift's `Int`). The JS backend keeps it a JS `number`, exact within ±(2^53 − 1), and a dev build now traps an `Int` `+`, `-` or `*` (and `+=`, `-=`, `*=`) whose result leaves that range (`$int`, a `RangeError`), as Swift traps an overflow; a release build emits the plain arithmetic. An integer literal outside the range stays B0105, now worded for the JS backend. The spec's 4.1 and 4.3 say so.
- Bloom 2.0 at the TS boundary:
  - a struct field whose default is `none` is optional in the emitted TS and `.d.bloom.ts` (`readonly boosts?: number`);
  - a TS `T | null` reads as `T?` (it was `Foreign`), and every test of an optional is loose (`!= null`), so a TS `null` is `none`;
  - `x || d` of a non-`Bool` optional is JS's `||`;
  - a keyword may name a struct's or a protocol's property (`let none: String`, read `copy.none`).
  - a TS value checked as a `T?` reads TS's `null` as `none` (`(x ?? undefined) satisfies T | undefined`), except in a record literal's field, whose check takes the `null` (`satisfies T | undefined | null`); a `??` chain already ending in such a check gets no second `?? undefined`.
- **`.share`, `.bookmark`, `.bookmarkFill` and `.menu` are Bloom's own glyphs:** `Icon(.share)` draws `ShareIcon` (and `BookmarkIcon`, `BookmarkFillIcon`, `MenuIcon`) from `src/icons/social`, as `.like` draws `LikeIcon`, matching Mention's post actions, not `RiShareLine`/`RiBookmarkLine`/`RiMenuLine`.
- A `private` top-level declaration is its file's only, as TS's file scope is: it may share a sibling file's `internal` or `public` name, which it shadows inside its own file, where it was B0807. Two `internal` or `public` declarations of one name in a module stay B0807.
- A string counts user-perceived characters, as Swift's does, on the TS backend as on the native ones: `"👍🏽".count` is 1 (it was JS's `length`, 4), and `slice(a, b)`, `firstIndex(of:)`, `lastIndex(of:)`, `paddingStart(to:)`/`paddingEnd(to:)` and a regex match's `start`/`end` are character offsets, so one read off one API indexes another. `s.count` compiles to `characterCount(s)` (no segmenting for a string with nothing at or past U+0300).
- `s.utf16`, Swift's `UTF16View` (`@Transparent`, the string itself at run time), has JS's UTF-16 units for what counts them (a server's length limit): `count`, `isEmpty`, `slice`, `prefix`/`suffix`, `firstIndex(of:)`/`lastIndex(of:)`, `paddingStart`/`paddingEnd`.
- The regex conformance corpus (`conformance/regex/`) is this package's; `record.mjs` records Node's `RegExp` on its own, and `test/regex-conformance.test.ts` runs the TS runtime against it (every case conforms, offsets in characters).
- TS's types are claims, Bloom's are guarantees. A `?.`, `?[…]` or `??` written on a value whose type comes from TS (a `Foreign`, a type read from a `.d.ts`, or what is read from one) keeps its runtime form where TS says the value is always there (`viewPost?.authors?.map { … } ?? []`), where it was B0201. On a Bloom type it stays B0201.
- `xs?[i]` is Swift's optional subscript, emitted `xs?.[i]` (it read as `xs?` then `[i]`, an early return).
- `{}` is the empty record where a struct's optional is expected too (`viewPost?.metadata ?? {}`), where it was read as a closure.
- `ts.state ?? {}` where the TS type has required fields is TS's `State | {}`: a `Partial<State>`, whose fields read as optional (emitted `{} as Partial<State>`).
- A `let`, and a view's `let` member, keep the claim of the TS value they hold (`let path = usePathname(); path?.endsWith(…)`).
- A closure's parameter may be wider than the one expected (`{ file: File? in … }` where `(File) -> Unit` is taken), as Swift's `(T?) -> U` fits `(T) -> U`.

### Performance

- Fewer emitted bytes: a `match` over a fieldless enum whose every arm reads or patches the field named like its case is one keyed access (`prefs[key]`, `{ [key]: v }`), a view body that is a hoisted tree returns it with no memo slot, a short string `let` of names is recomputed rather than cached, and a child that is a name has no cache slot. The cost gate's fixtures go from 1868 / 1341 / 3995 bytes (minified / gzip / Hermes bytecode) to 1709 / 1251 / 3707, below TypeScript with the React Compiler's 1684 / 1234 / 3804 in gzip; Mention's Notifications module from 4912 / 1792 / 7669 to 4598 / 1694 / 7386.
- Fewer emit allocations: a fragment's first piece is moved in, blocks, joins and wraps are built at their final size, and the token vector and the source map's mappings are sized once. (Its code already shipped in 1.8.0, whose notes left it out.)
- `bloom build android` bundles for Hermes: `bloom-metro.js` uses the `hermes-stable` transform
  profile (React Native's bundle command left it at `default`, the transforms for an older
  engine), and an adopted Expo app's Babel preset is told the engine is Hermes, as Expo's CLI
  tells it. bloom's own Metro files are inputs of the bundle task, so a change there rebundles.
- A hook function's (`func useX`) top-level `let`s are memoised in one cache on their exact dependencies, as a view's members are, and React's `useMemo`/`useCallback` there are plain `let`s: no hook slot each, as the React Compiler's cache for a custom hook did for the TS (PostItem's `usePostRowModel`: 45 of them). A `let` that calls a hook, a cheap read, a class instance and a value a later statement writes in place stay plain; a hook function with nothing to cache is emitted as before. A closure there is each caller's own, built once in its cache, never a module constant: what it builds can be an identity (`useState({ ({}) })`, a per-row owner). Each closure a view hoists to module scope has a name of its own in the module (two could both be `$fn2`).
- Smaller memo caches. Member `let`s (and `fn`s) written one after another on the same
  dependencies share one test, so Mention's ContentWarning's three `t(…)` strings are one `if`.
  A leaf (a node and its modifiers, with no child view, closure or call among its arguments)
  that reads its one dependency once is built with its parent instead of in slots of its own.
  ContentWarning drops from 35 slots to 27 and is 142 B smaller minified. Every golden that
  changed got smaller (the largest by 147 B), and the cost gate is unchanged.
- React's `useMemo` and `useCallback` written as a view's members (TS the codemod kept) are plain members, memoised in the view's one cache on their exact dependencies: no hook slot each, as the React Compiler folded them for the TS. `let f = useCallback({ … }, deps)` is `let f = { … }`, and `let x = useMemo({ e }, deps)` is `let x = e`. A hook function keeps its calls.
- A tree of TS components alone (`Suspense(fallback: none) { Panel(…) }`: no modifier, no Bloom node, no branch) where TS takes a React element is the TS element itself, `$jsx(Suspense, { children: $jsx(Panel, …) })`, as the TS wrote it. Before, it was `toElement(Embed(($render) => …))`, a `LanguageRoot` with an `Embed` per component, so TS could not read its props (`render(close).props.children.props.title`) and it mounted more fibers than the TS. Inside a Bloom tree, such a tree is one `Embed` of the TS element, with no render function. Several children are `jsxs`.
- `BloomVideo`: the players' first buffering goes in the order they were made, at most 3 at once,
  while the ones already playing load only the 2 s that keep them playing. On the 8-video bench
  this brought the first video's first frame and the 8th's ~65 ms earlier.

### Fixed

- `bloom build android` rebuilds the JS bundle when a `.bloom` source, a string catalog or the standard library changed: React Native's Gradle plugin tracked only JS and TS files in the build directory, so the APK kept the previous bundle.
- `BLOOM_LINK` with both `@oxy.so/bloom-language` and `@oxy.so/bloom-language-compiler`: packing
  the first no longer deletes the second's fresh tarball (the stale-pack cleanup matched by
  prefix), which failed `bloom build` at `bun install` with `ENOENT extracting tarball`.
- A generic call's witnesses are imported where the source does not name them: a `<T: Codable>` call passes another file's `Page$$codec(Post$$self)`, and `FeedModel(…)` its `FeedModel$$init`, so a module that uses a type of another file without naming its codec or `init` builds. ADR 0002's three Mention examples compile as written (`examples/Mention`), and their emitted TypeScript passes a strict tsc check.
- The Bloom router opens the deep link that starts the app (`demo://post/3` with the app stopped) on its route: it reads the link before the stack's first frame, so the stack starts with the route. A push in the stack's first frames was lost, and the app stayed on the feed with the post rendered behind it.
- **A view a TS callback prop gives crosses as an element:** a closure given to a TS component's function prop Bloom cannot type (`FlatList`'s `renderItem: ListRenderItem<ItemT>`) that gives a Bloom view returned the node raw, and React threw "Objects are not valid as a React child". It is `toElement(Row(…))`, as a view given to such a prop already was (mention14 closure-view-to-reactelement).
- The exit check (`crates/lang/tests/tsc/check-exit.sh`) maps the language's family entries (`@oxy.so/bloom-language/inputs`, …) as the fixture check does, so an exit-demo module importing one type-checks (it failed with "Cannot find module").
- **`x ?? (c ? a : b)` is the branches' type:** with no `none` branch it is `Float`, as Swift's `T? ?? T` is `T`; it was `Float?`, so comparing or returning it was B0201 (mention15 coalesce-ternary-optional). A branch written `none` keeps it optional.
- A dictionary's element written in place (`table[key] = value` on a `var`) is `{ ...table, [key]: value }`. It was a list's `$at(table, key, value)`, which threw at run time (`items.slice is not a function`).
- **Silent wrong renders:** Bloom views reaching TS element positions crossed raw (React's "Objects are not valid as a React child", or an empty element read as present). Now each crosses as `toElement(view)`:
  - a modifier's object fields TS types `ReactNode` (`.header({ right: saveAction })`, a Dialog's `DialogHeaderConfig`; `buttons`, `logo`, `linkView`, `sectionIndex` too), from the spec's generated `elementFields` (mention13 header-right-node);
  - a TS prop typed `ReactElement | null` (an optional element stays one, generic components included) and a function value given where TS takes one returning an element (`renderCell: (item: T, size: number) => ReactElement`: `(...a) => toElement(renderCell(...a))`) (mention13 generic-ts-component-node-props);
  - an optional view (`meta: View?`) is `meta == null ? undefined : toElement(meta)`: `none` stays `undefined` (mention13 optional-view-to-reactnode).
- **Invalid TS emitted:** a view with a prop named `props` declared it twice (`const { name, props } = props`, a SyntaxError); a module with a prop or a local named `props` names the view function's own parameter `$props`. A module that imports React's `useState` (or `useEffect`, `useRef`, `useId`) itself beside a hook-local `@State var` got a second `import { useState } from "react"`; the emitter's own import of a name the module already imports from that module is that binding (mention13 hook-state-import-clash, lang-native-android-2's `props` prop). The emitter's other names (`$c`, `$t0`, `$view0`, `$fn0`, `$jsx`, `$json`) start with `$`, which no Bloom identifier can.
- **A wrong index at runtime:** `xs.enumerated().map { (i, x) in … }` in a view, whose closure captures nothing and is hoisted out of the view, was passed only the element (`xs.map((v0) => $fn0(v0))`), so every index was `undefined` ("NaN. Bloom"). The call passes the index too.
- A package's `exports` subpath patterns resolve as Node and TS resolve them (`"./icons/Ri*"`:
  the longest matching prefix, its `*` replaced; a conditions object read `types`, then
  `react-native`, `import`, `default`; a list's first entry that resolves). Every Bloom icon
  (`@oxy.so/bloom/icons/RiHeart3Line`) was B0602 and `Foreign`; it is now its declared
  component.
- **`as? JSError` on a TS value:** `(error as? JSError)?.message ?? fallback` on a TS value Bloom does not type (a `.catch` callback's error, a `JSONValue`) was B0601 "a `Foreign` value flows into `Error`". The cast tests it at run time, as Swift's `Any as? Error` (`JSError.cast(error as unknown as Error)`); `HTTPError` likewise (mention15 foreign-as-jserror). `CheckResult.foreign_casts`.
- **A runtime crash refused at compile time:** a Swift collection method JS arrays do not have (`enumerated`, `compactMap`, `firstIndex`, `lastIndex`, `allSatisfy`, `dropFirst`, `dropLast`, `reversed`, `sorted`, `removingDuplicates`, `chunked`, `joined`) called on a TS value Bloom could not type was emitted as a JS method call, "enumerated is not a function" at render. It is B0601: give the value its Bloom type first. A TS array type (`T[]`, `readonly T[]`, `ReadonlyArray<T>`) is already a Bloom list (mention13 foreign-enumerated; a zustand selector's result is not typed yet).
- A list or record literal where a TS type is expected (an annotation, a TS function's parameter) has each element and each field checked by TS on its own, as TS checks a literal against its context: `let s: Style = { transform: [{ scale: 0.5 }, { translateY: y }] }` was B0205 "`{ scale: Float }` has no field `translateY`", the first element typing the rest. So is a literal given to a prop Bloom cannot read, or to an optional TS prop (`style: [TABS, { borderColor }]` on React Native's `ScrollView`, whose props extend `ViewProps`: lang-mention-11's style-list-records, Mention's EmojiPickerSheet).
- **A render-time crash:** a cache's dependency on a TS value's field (`job.id`, read by a handler only after its own guard) was read as `job.id` in the cache's test, which runs at every render, before any guard: with `job` undefined (a query still loading) the view threw. A dependency read through a TS value (or an optional) is `job?.id` (mention13 memo-dep-guarded-read).
- An `if … else` or a `switch` on a line of its own, and the last one of a closure TS calls whose type Bloom does not know (`.onPress { if let id { work(id) } else { … } }`), is a statement: each branch's lines are statements, and an async call in one is B0430 at that call. It was checked as a value, B0430 on the whole `if` and B0201 on the other branch (lang-mention-11's handler-tail-if: Mention's settings/pages/privacy blocked and restricted).
- **A silent lost write:** a closure that writes the view's `@State` only inside a `do`/`catch` (or a `guard`, a `defer`, a nested closure) was hoisted to module scope, where its setter is undefined: the write threw, a `catch` swallowed it, and the state never changed (Mention's EmojiPickerSheet recent emojis). A closure with any assignment stays inside the view function (mention13 hoisted-closure-state-write).
- A hook function's `@State var x = f()` computes its initial value once, on the first call (`useState(() => f())`), as a view's `@State` does; it ran `f()` on every render.
- A name imported from "js" is emitted as the JS global itself: `import { Infinity } from "js"` was emitted `Infinity_`, a keyword's mangling, which threw a `ReferenceError` at run time.
- `Double.infinity` and `Double.nan` (the standard library) are JS's `Infinity` and `NaN`, with no "js" import.
- A JS global imported from `"js"` is called as the function it is, never as a TS component, whatever its case: `Number(capacity) > 1000000` (JS's conversion) and `String(n)` were B0207 ("a component takes its props by name"). Mention's EventEditor.
- **A runtime crash:** a React `lazy` component whose loader was not exactly `import("./X")` (a chain on it, `lazy { import("pkg").then { m in ({ default: m.Text }) } }`, or a named loader, `lazy(load)`) was a plain value, called as `Lazy({ … })`, and a `LazyExoticComponent` is not callable (a TypeError at the draw). Whatever its loader, `lazy`'s result is a component, drawn as `$jsx(Lazy, { … })` (mention13 lazy-component-called).
- A text run may be a view in one branch and a string in the other, as TS's `RawText(href ? Embed(<Link>) : primaryText)` is: `RawText(c ? Text("v") : s ?? "")`, `Text("by ", c ? Text("✓") : "@")` and a `String?` branch (nothing for `none`) are one Text host whose child is either, emitted as written (B0201 before, View against String). Mention's UserName, in every post row.
- **A narrowing is not a second declaration:** after a guard (`if amount == none { return none }`), the narrowed `amount` was reported "declared twice in one scope" (B0217), both labels on one span, so the file did not compile (mention14 narrow-guard-redeclared, 12 corpus files). B0217 is for two declarations only.
- A narrowed name is its source's dependency. Inside `if sliceKey != none` (or `if x is T`), a child cached on what it reads depended only on its other reads, so a recycled row kept drawing the first `sliceKey` it saw (Mention's `ThreadHoverOverlay`). `if let`, `guard let`, `switch` patterns, `for` and `as?` bind locals of the body, which a child's cache never reads, and were not affected.
- `Date.formatted(date: .numeric, …)` writes what Swift writes, the numeric date with the full year ("11/26/2026" in English, "26/11/2026" in Spanish), not Intl's `short` style ("11/26/26"). With a time it is Intl's numeric fields too ("11/26/2026, 6:05 PM").
- A binding's getter may be the value or `none`, as SwiftUI's optional selection is: `.selection(Binding(get: c ? "anyone" : none, set: { value in … }))` is no row chosen when it is `none`, and the setter still takes a chosen value (`ReplyPermission`, not `ReplyPermission?`). The setter is read first, and the getter is checked as its value's optional. It was B0201 in Mention's ReplySettingsMenu.
- **A silent miscompile:** an optional call of a method lowered to a function of its receiver dropped its `?.` guard, so `p?.twice(2) ?? 0` emitted `P$twice(p, 2) ?? 0` and a `none` receiver ran the method on `undefined` (`d?.formatted(…)` and `d?.timeIntervalSince(x)` on a `Date?` threw). An extension method, a standard library method and a protocol witness called through `?.`, or through an earlier `?.` of the chain (`a?.b()?.c()`, `a?.b.c()`), now read the receiver once and run only when it is not `none`, as their getters already did.
- A subscript is a link of an optional chain, as Swift's is: `q?.xs[0]` is `Int?` (it was B0201 on `[Int]?`), and a subscript after a guarded call reads through `?.[`.
- An implicit member after `??` takes the left side's type, as in Swift: `x ?? .nan`, `d?.timeIntervalSince1970 ?? .nan`, `n ?? .zero` (B0212 before). An implicit member reads a built-in type's static members (`let z: Double = .infinity`). `Int.zero` and `Double.zero` are new.
- A value `||` whose last right side is present is present, in parentheses or not: `handle(u) || (u.displayName || "user")`, a TS `string | null` beside a TS optional member, is a `String`, as JS's `||` with a non-empty literal last never gives `undefined`. A TS value on the left of the inner `||` made it `String?` (Mention's postMenuActions).
- `{ ..base, k: v }` is copy-and-change: a key written after the spread replaces base's field, as JS's `{ ...base, k: v }` does, where it was B0208 "`k` is given twice" when no struct was expected (Mention's settings/pages/feed, jobs/index, AddToListSheet, MerchantInstallmentSettings, EmojiPickerSheet). Only a key written twice is B0208. A literal whose first entry spreads a struct, and whose keys are all that struct's fields, is that struct, each key checked against its field's type, with or without an expected type.
- **A record update of a TS interface state parses:** `draft = { ..draft, enabled: false }` on a `@State` of a TS interface type emitted React's functional update with the object literal as the arrow's body unparenthesised (`setDraft((draft) => { families: … })`), which TS reads as a block, so the module did not parse. It is `setDraft((draft) => ({ … }))` (mention14 record-update-arrow-body).
- **Invalid JS emitted:** a name declared twice in one scope (`let { data: xs } = load()` then `let xs = xs ?? []` in a view's body, or two `let y` in one block) was accepted, and the memoized emit declared `let xs` twice ("Identifier 'xs' has already been declared"). It is Swift's invalid redeclaration, B0217, with a fix-it renaming the first. A shadow of a parameter, a prop or an outer scope's local stays one (`let x = x ?? 0`) (mention13 same-scope-shadow).
- A member Bloom respells keeps its spelling through `?.`: `query.data?.count` with a generic `data: T?` and `T = [Post]` is `query.data?.length`, and `xs?.first` is `xs?.[0]`, where both stayed as written and read `undefined` in JS. A view's cache depends on the object, not on the respelled member, so it redraws when the data changes.
- A member that wraps its object, read through an optional chain (`feed?.items.isEmpty`, `feed?.tags.keys`, an extension's property, `feed?.name.toInt()`), is `none` when the object is, where it gave `false`, threw, or was handed `undefined`; the link after it carries the `?.`.
- A struct construction leaves a field out of the object when its default is `none` and the call leaves it out or gives `none`, where it wrote `field: undefined` and so overrode a library's merged defaults (TanStack Query's `staleTime`).
- A TS value given to a TS generic's type parameter (`mergeIdentity<T extends IdentityHolder>(actor: T, …): T` with a `Foreign` actor) makes `T` that value's type, where `T` was left unsolved and the result's members were B0205 (`_` has no member `name`).
- A module constant that names a view (`public let PostItem = PostItemContent`) is declared as that view (`typeof PostItemContent`, with a private view declared beside it), where its `.d.bloom.ts` was a function of the view's fields, so every TS `PostItem({ post })` failed tsc.
- An untyped `Foreign` (TS's `unknown`) stays untyped through a call, a member read and an index, where its TS type was `ReturnType<>` or `["name"]`, which Babel refuses ("Type argument list cannot be empty") in a hook's inferred return type.
- A `let` or `var` that shadows a parameter, a prop or an outer local (`let x = x ?? 0`, `let isNested = isNested ?? false` in a view's body) takes a JS name of its own (`x$1`), where it was a second `const x` in the parameters' scope (Babel: "has already been declared") or a `const x = x` that read itself before it was set.
- A view member of a stored property's name (`var isNested: Bool? = none` and `let isNested = isNested ?? false`) is B0217, where it emitted a second `const isNested` beside the props' destructuring, which Babel refuses. The stored property takes the default itself (`var isNested: Bool = false`).
- An unannotated `.tsx` function that returns an embedded-language `view()`'s node, or `null` (Mention's `AccountBadge`), is called as TS called it, where it was mounted as a React component and React got the node object ("Objects are not valid as a React child").
- In a `.d.bloom.ts`, a view's `T?` prop and a function's `T?` parameter also take TS's `null` (`T | undefined | null`), which Bloom reads as `none`, so a TS caller passing `OpenPostPanel | null` type-checks.
- A closure where TS takes a function returning a React node returns its view as an element inside parentheses too (`{ p in (Row(post: p)) }` is `toElement(Row(…))`), where React got the node object.
- A list given where a node takes its rest children (`Text(runs)`, `RawText(parts)`) is spread into them (`Text(...runs)`), where the list as one child drew nothing.
- A `@State` optional narrows as a local does: `selected == none ? "All" : label(selected)`, `if rating != none { onSubmit(rating) }` in a handler, a member chain of one (`draft.title != none`). A state's value is the render's, and a handler that writes it and reads it again is already B0410. It was B0201 (`found String?`) in Mention's saved posts and feed rating screens.
- **A silent change to JSON:** a struct's `static let` (`static let empty: [Post] = []`) was one of its fields, so `Post(…)` took it as an argument with its default and derived `Codable` wrote and read an `"empty"` key. It is the type's (`Post$$empty`), never a field. Classes and enums already kept theirs apart; a view's `static let` stays a constant of its body.
- **A cancelled task's request is cancellation only:** an HTTP call in a `.task` (it takes the task's cancellation, now through an extension method too: `api.send(.get, path)`) cancelled mid-flight rejected into the task's `catch`, which set an error state and reported a failure for a view that had moved on. A throw once the task is cancelled stops the task: no `catch` runs and nothing is set after it. Runtime tests abort a superseded request and one whose view left.
- **`fatal()` is `Never`:** `URL.parse(s) ?? fatal()` is a `URL`, not a `URL?` (`fatal` was generic in its result, which took the optional). `Never` is a type name: what does not return.
- An optional only by a guard Bloom kept on a TS value TS types as present fits a TS parameter: `postPermalink(viewPost?.id)` with a TS `viewPost: HydratedPost`, directly, through a chain (`post?.user.name`) or through a `let`. TS's own type there is `string`, and TS checks it where it lands; a cache of such a `let` declares no type, so TS's is the one it reads. A TS value TS types as optional (`metadata?.slug`) stays B0201. It was B0201 in Mention's postMenuActions.
- A TS function component typed as emitted declarations type it (`function EngagementBar(props):
  import("react").JSX.Element`, every Bloom component) is a component again: drawn with a trailing
  builder, its lines are the component's `children` (or the one node prop it declares in their
  place). It was called as a plain function, and the builder's nodes were dropped, so the file
  compiled and drew an empty bar.
- A builder's nodes are never dropped silently: a component with no `children` and no node prop
  left for the builder is B0506, `children:` beside a builder is B0207, a trailing closure past a
  TS function's parameters is B0207, and a node on a line of its own outside a builder is B0506.
- react-native's `View` (`declare const $$View: typeof View`) and a namespace's components
  (`import * as Skeleton`, `Skeleton.Region { … }`) and a component's UpperCamel static
  (`Button.Group { … }`) are components too, their builders their
  children. An `if` without `else` passed where a modifier takes a value
  (`.accessory(if open { row })`) is an optional child.
- One line of text in a TS component's builder (`TextFieldLabel { label }`) is its text children,
  as JSX's `<TextFieldLabel>{label}</TextFieldLabel>`.
- **A runtime crash:** a TS component declared as a function const and exported through `typeof` (react-native 0.81+'s `declare const Switch: (props) => ReactNode; declare const $$Switch: typeof Switch`) was called, `Switch({ … })`, so its hooks ran in the caller and React threw "Rendered more hooks" when it was drawn in a branch. It is an element, `Embed($jsx(Switch, { … }))`, as an `FC`, a `memo`, a `forwardRef` or a `NamedExoticComponent` is (mention13 ts-component-called).
- A TS generic parameter's constraint is the soft context of a literal given for it, as TS's inference reads it: `useAnimatedStyle(() => ({ transform: [{ scale: … }, { translateY: … }] }))` (`<Style extends DefaultStyle>`, Mention's ProfileHeader) checks the callback's result literal against `DefaultStyle` element by element, and `StyleSheet.create(video: { … })` each option against its member of the constraint. The type parameter is still TS's to infer from the literal, with no excess-field check. A literal given to any TS function Bloom cannot read is checked against that parameter's TS type the same way.
- A conditional where a TS type is expected checks each branch against it, never joining the branches: `minHeight: web ? "var(…)" : 384` (RN's `DimensionValue`, ContentSkeleton) was B0201.
- A generic TS interface named with the enclosing function's type parameter stays generic, so instantiating the function reaches its fields: `useSharedValue(0).value` is a `Float`, not the name `Value`.
- `==` and `!=` on a literal union narrow it in both branches, through `||`, `&&` and `!`, and after a guard that returns, as TS narrows it: `mode == "adaptive" || mode == "system" ? "system" : mode` gives the other branch `"light" | "dark"` (lang-mention-10's union-eq-narrowing, Mention's appearance page). The branch where a TS discriminated union's tag test fails is the other member, when one is left (`item.origin == "server" ? item.post.title : item.draft.name`, DraftsList).
- A list literal where a `[T]?` is expected is a `[T]`, its literals taking `T`: `post.metadata?.replyPermission ?? ["anyone"]` beside a TS `ReplyPermission[]` (a string literal union) fits, and so does `["nobody"]` given to a `[ReplyPermission]?` parameter. It was B0201 (`found [String]`).
- **A silent wrong render:** a view called through a `let` alias of it (`public let PostItem = PostItemContent`, from its own module or another) was emitted with positional arguments, `PostItem(post, open)`, so the view's props were the post itself. An alias of a view is that view: `PostItem({ post, openPostEngagement: open })` (mention13 view-alias-call).
- A `VirtualList`'s row closure written in place (`VirtualList(people, { row in … })`) is typed `VirtualListRow<T>`, what FlashList hands it at draw time: `row.item` is the item and `row.index` its index. A row that read the item's fields off the row itself (`{ person in Text(person.name) }`) type-checked and crashed on the first draw; it is now B0205, with the help "a row is `{ item, index }`: the item's `name` is `.item.name`".
- A TS component given by name to a TS component's prop (`EmptyState(icon: RiLinkM)`, the prop a `ComponentType`) is passed as it is. Where Bloom cannot read the props, every view among them crossed as an element, the named component too (`icon: toElement(RiLinkM)`), so the receiver got an element where it takes a component (Mention's SourcesSheet).
- A localization catalog rewritten within one tick of the kernel's coarse file clock is read again: the catalogs are cached on a hash of their content, not their modified time, which two writes in a row can leave unchanged (as on Seldon's CI VMs), so a key just added could be reported missing (B0840) until the next unrelated change. `clear_caches` now forgets them too. (Its code already shipped in 1.8.0, whose notes left it out.)
- A `struct X: ViewModifier` imported from another `.bloom` module is applied with `.modifier(X())`, as one of the same file is: it was B0421 "`X` is a modifier, applied to a view". A stateful modifier (`@State` in it) is never hoisted to module scope, where its hooks ran at import and threw ("Cannot read properties of null (reading 'useSyncExternalStore')"): it runs per render in the view applying it. Mention: every gated route (feeds, lists, lists/[id], lists/create, feeds/marketplace, communities/[id]/bans).
- A memoized value that calls a method on an optional (`let t = title?.trimmed()`) depends on its receiver, `title`. It was keyed on `title?.trimmed`, the method's name read as a JS property (always `undefined`), so it computed once and never again (Mention's PostArticleModal never showed a fetched article).
- A narrowed `@State` narrows its reads only (a regression of `==` narrowing a literal union: `if step == "review" { step = "edit" }` was B0403): inside `if report != none { … }` or `if step == "review" { … }`, `report = none` (in a closure too) and `$report` are the state's, `$report` a binding of the narrowed type (TS's `[report, setReport]`). They were B0403 "cannot assign to `report`" and B0505 (Mention's MembershipContentCard).
- Counting a string no longer loads the UI runtime. The standard library carries the language's string helpers (`text.ts` and its break table, the same source, written to `.bloom/std/Bloom/`), and its `runtime.ts` and a package's emitted `s.count` / character slices import them from there, not from `@oxy.so/bloom-language`'s index, which loads `render.tsx` and every Bloom component. Every std module (Core, Localization, JSON, …) loaded it before, an app load cost, and in Jest it ran before a test's `jest.mock('@oxy.so/bloom/button', …)`, so the mock was not drawn (Mention's commercePickerPaging, PostArticleModal, FeedInterstitial, TrendsWidget, savedScreenRevalidation). A file outside a package keeps the index. No new export subpath.
- **The grammars read what bloomc reads:** the tree-sitter grammar parses labelled loops (`outer: for … { break outer }`, `continue outer`), a hook function's `@State var`, `===`/`!==`, a protocol composition (`Named & Counted`) and a closure with its signature (`{ () -> [Row] in … }`), and highlights `===`/`!==` and loop labels; every tracked `.bloom` file parses again. The language server offers the 2.0 contextual keywords (`func`, `guard`, `break`, `continue`, `do`/`catch`, `try`/`throw`, `extension`, `protocol`, `class`, `actor`, …) beside the reserved ones (`bloom_lang::CONTEXTUAL_KEYWORDS`).

## 1.8.0

### Compatibility

- A `.bloom` module with an `@Observable` model needs `@oxy.so/bloom-language` 2.1.0 or newer, which has `Observable` and `useObserved`.

### Breaking

- The standard library's BloomData `Action` is now `Mutation` (`Mutation.make(name, optimistic:) { … }`, `run(input)`), so BloomUI's `Action` node in an `ActionBar` is no longer shadowed. The standard library's `HTTPError` gains `response` and `static func cast(_:)`, which also reads an Axios error.

### Added

- Bloom 2.0's surface (ADR 0002, phase A): views written as Swift writes them, `switch`, `guard`, `throw`, `try` and `do`/`catch`, typed errors, `@Observable` models whose views subscribe only to the fields they read (decided at compile time), protocols and extensions with static dispatch, constrained generics and `any P`, `@Binding` reads and writes, and `x!` (a trap on `none` in a dev build).
- The Bloom toolchain: directory modules and `Package.bloom`, `extern` binding modules generated from a `.d.ts` (`bloom bind`), `test("…") { #expect(…) }` on the test runtime, and the `bloom` command line (`new`, `check`, `fmt`, `build`/`run` for web and Android, `test`, `add`, `bind`; `bloomc` is its alias). `bloom new` pins the Bloom, language and compiler versions this release ships with. `bloom check` caches each file on the interfaces of the files it reads.
- The standard library (phase B), implicit in every package file: Core (`String`, `Array`, `Dictionary`, `Set`, `Optional`, `Result`, `Error`), `URL`, `Time`, localized strings checked against the catalogs, BloomData as `@Model`, `@Query`, `Source`, `Action` and `Realtime`, `async let` and actors, and `Ref<T>`.
- Bloom 2.0, from the Mention corpus: an unannotated TS hook's result is read from its body, and `ReturnType<typeof useX>` resolves through it (for a `.bloom` hook too); a TS optional parameter takes `T?`; a conditional ending in `none` is the optional of its branches, at any depth and as a list item; `.id()` works on every node; a TS type named through re-exports is its declaration, so a callback alias types a closure's parameters; `catch let e as T` tests the error and `e as? T` casts it, through `T`'s `static func cast`; TS object types fit structurally; a record indexed by a union of its keys is the type of those fields; react-i18next's `t` gives a `String`; and a Bloom view where TS takes a React element is emitted as `toElement(view)`.

### Changed

- An array's subscript `xs[i]` is a `T`, as in Swift: a dev build traps out of range (`RangeError` naming the index and the count), a release build reads it as is; `xs.at(i)`, `first` and `last` are the optional reads. A dictionary's `d[k]` stays `V?`.
- The Mention corpus' compiler gaps (M1–M9): platform files (`X.native.bloom`, `X.web.bloom`) are one module's alternatives, imported by their base name; a class of another file is imported with its `init`; a reference is a class in `@State`, and a host view's instance a `ViewRef<T>()`.

### Fixed

- The WASI `bloomc` (the fallback on a platform with no prebuilt one) starts in the working directory again, and on Windows, where Node's WASI cannot list a directory, `check` and `fmt` are handed the `.bloom` files under one.
- A route added within a clock tick of the last read is seen: the route table is read again for a folder modified within 2 seconds of the read, as git treats a racily clean file.
- `BLOOM_LINK` installs a linked checkout as it packs (its `pack:local` script when it has one, else `bun pm pack`), never as a copy of the directory. bun copied all of a `file:` directory, the checkout's examples and their `.bloom/build/` included, each holding the last linked copy, so every build nested one level deeper until the tree was too deep to delete. A pack that would carry a `.bloom` build is refused, and a rebuilt checkout is installed again on the next build (the tarball is named by its content), with no `.installed` stamp to delete.
- A native release bundle builds again with `withBloomLanguage`. 1.7.0 wrapped each Metro cache store with `Object.create(store)`, and Expo's `BinaryFileStore` keeps its state in private fields, so Metro's reset before a release bundle (`clear()` on the wrapper) threw "Cannot write private member #prepare to an object whose class did not declare it". The wrapper now hands every call (`get`, `set`, `clear`) to the store itself. The web export, which resets no cache, was not affected. (Mention's Android release bundle on 1.7.0.)

## 1.7.0

### Compatibility

- A `.bloom` module needs `@oxy.so/bloom-language` 2.0.0 or newer: bloomc imports each view's constructor from its family's entry. A TypeScript chain compiles against the language 1.x and 2.x alike: a view's constructor is read from the root or from any family's entry.

### Added

- `bloomc`, the `.bloom` command line (`build`, `check`, `fmt`), ships in each platform package as `bloomc.<platform>`; `npx bloomc` runs this platform's, and the `bloom-lang-check` bin checks a project's `.bloom` files.
- `.bloom`, phase 1 of ADR 0001 (`docs/bloom-lang-spec.mdx`): record literals and inline record types, string-literal unions with exhaustive `match`, key paths, structural `==`, optional calls and rest spreads, an `effect { … }` member, an `equal(old, new) { … }` member (`view()`'s comparator), props spreads, `Map` and `Set`, `@ref`, `Int` widening to `Float`, typed routes from the app's `app/` tree, `catching { … }`, and TypeScript interop with class components, `memo`, `lazy` and react-native's values.
- bloomc checks a node's arguments against its constructor's signature (the spec's `signatures`): the count, string, number and boolean arguments, and bindings.

### Changed

- A view's constructor imported from a family's entry (`import { Rating } from '@oxy.so/bloom-language/rating'`) is a language view, as one from the root is; the entries are generated from the language (`entries.generated.rs`).
- bloomc imports each view's constructor from its entry (`@oxy.so/bloom-language/inputs` for a `TextField`), from the generated table (`entries::module_of`).
- The chain rules (glass, toolbars, icon-only controls, untagged choices…) are one module that the TypeScript pass and bloomc share; bloomc checks its own tree with it instead of printing TypeScript and parsing it again. The TypeScript diagnostics are unchanged.

## 1.6.0

### Added

- `.bloom` modules: Bloom's own language (ADR 0001, spec draft 0.1), with structs, enums, `T?`, `Result`, exhaustive `match`, generics, closures, `async`/`await`, `task {}`, `defer {}`, views, screens and `@state`, compiled to typed TypeScript on `@oxy.so/bloom-language`. Each view gets its own memo cache, and structs, enums, `T?` and `Result` cost nothing at runtime. TypeScript imports are read through their declarations, resolved from the project root, and a value the compiler cannot type is `Foreign`. Source maps lead back to the `.bloom` file.
- The Metro worker and the Jest transformer compile `.bloom` modules, and `withBloomLanguage` adds `bloom` to Metro's `sourceExts`. A throw in a `.bloom` handler is reported at its `.bloom` line.
- The Node addon has `compileBloom`, `checkBloom` and `formatBloom` beside `compile`.
- The `bloom-lang-dts` bin writes `Name.d.bloom.ts` beside each `.bloom` file, so TypeScript can import `./Name.bloom` (with `allowArbitraryExtensions`).

### Changed

- Checks chains against the spec on `main`, which adds a screen's `.ownScreen()` and `.provider(Component, props)` (#972). The language release that draws them comes next: the language 1.7.0 has neither, and its types refuse them.

## 1.5.0

### Changed

- An offset's axis takes points computed at render (`.offset({ y: nudge })`) and rejects a number written out with the token to write, as a frame's lengths do; the frame length `'auto'` and the stacking level `'1000'` are tokens.
- A dynamic `toElement(chain)` whose chain is host views alone, modified only by what reads nothing (the spec's `reads`) and taking no handler or ref, stays a `toElement` call: the runtime draws it as those views, with no boundary for a `LanguageRoot` to build it in. A chain with an `.onLayout()` or a `.ref()` is still built by the boundary, so the React Compiler reads them as a JSX prop.

## 1.4.0

### Changed

- Checks chains against the language 1.6.0 spec: the new modifiers, tokens and roles are accepted (among them `.textShadow()`, `.accessibilityElement()`, `.focusable()`, `.collapsable()`, `.sticky()`, `.cursor()`, Dialog's `.control()`, `.detached()` and `.panelFrame()`, the inputs' `.inputMode()`, `.inputRef()` and `.onSelectionChange()`, and an app colour's `.opacity()`), padding takes points computed at render, and a variant under a settled condition takes what the chain takes except the spec's `variants.held.except`, so `when('native', (v) => v.accessibilityHidden())` compiles.

## 1.3.0

### Changed

- Checks chains against the language 1.5.0 spec: the CRM, music and media, and creator nodes, and the modifiers and tokens only they took, are refused, and a screen's `.replacesBottomBar()` is accepted.

## 1.2.0

### Changed

- Checks chains against the language 1.4.0 spec: `VirtualList`'s `.itemLayout()` and `.headerFitsContent()` are accepted, and the logistics nodes and modifiers the language 1.2.0 removed are refused.

## 1.1.0

### Added

- Checks the new language's chains (its modifiers, tokens and objects, a menu section's choices) against the spec, each diagnostic linked to its docs.
- A number written out where a token goes is refused with its token as the fix; a geometry parameter (a frame, a pinned edge, a stacking order) takes points computed at render.

### Performance

- Lowers `toElement(chain)` and a `view()` body's returned chain to a root that builds them, so the React Compiler no longer bails on the component; checked against `babel-plugin-react-compiler`.

## 1.0.0

First release. The build-time optimiser for `@oxy.so/bloom-language`: a Rust pass (Oxc, through a Node addon) in front of Metro's and Jest's own transformers. It is an optimisation; the runtime interprets every chain, and the pass changes only what it proves keeps its meaning.

### Added

- Hoists static chains to module scope, including the static prefix of a dynamic chain; names resolve through scope analysis.
- Adds `"use memo"` to every function passed to `view()`.
- Checks every chain against the language spec (unknown modifiers, wrong argument counts, literal tokens outside their set) and fails the build with the source line and a suggestion.
- `withBloomLanguage(config)` from `@oxy.so/bloom-language-compiler/metro`, a Jest transformer (`/jest`) and `compile` (`/compile`).
- Prebuilt addons, so installing it needs no Rust: `@oxy.so/bloom-language-compiler-linux-x64-gnu`, `-linux-arm64-gnu`, `-darwin-x64`, `-darwin-arm64` and `-win32-x64-msvc`, as optional dependencies, and the WASI build `@oxy.so/bloom-language-compiler-wasm32-wasi` for any other platform (a musl Linux, for one), which npm installs only when asked.
