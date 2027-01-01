# Toolbars that coordinate: the contract

A screen's top toolbar, its bottom toolbar and the tab bar are one chrome ([screen and chrome](dom-web-app/screen-and-chrome.md)). This note is
what an app may rely on when they change together, and what Bloom decides for the app instead of each screen wiring it. The behaviour is the
original Mention's (its header, its bottom bar, the kit's top toolbar and bottom bar before the kit was removed), written as Bloom's rule.

## 1. Back is the router's

On Android with `adaptiveControls`, the top row starts 6 dp below the safe area at any stack depth.
The toolbar, the edge gradient, the photo viewer and the first scroll row read the same metrics.
A second title line or accessory still increases the reserved room. Stack depth decides whether Back
appears. Embedding the same list one route deeper, for example in Studio, keeps it at the same height.

**A screen never declares its Back.** Bloom draws it where the stack the screen is in has a screen under it, and where the screen is not the
root of its stack (a page opened by its address, a screen that replaced the foot); it draws none on the stack's root and on a tab's page.

| | DOM | Kotlin |
| --- | --- | --- |
| Who knows | the navigator: every screen drawn over another gets `navigationBack` in its environment (`navigator.ts`) | the stack: a pushed layer is `LocalPushedScreen`, its Back the stack's `dismiss` |
| Who draws it | every top toolbar built in that screen takes it (`top-toolbar.ts`), so the one that is drawn has it, whichever level of the view declared the toolbar | `TopToolbar` (`Chrome.kt`): `back = onBack ?: (pushed && !hidden → dismiss)` |
| Away from the root | at the foot, a screen that is not the root (the panel's source in a panel) nor a tab's page has Back too (`awayFromRoot`) | such a screen never sits at the foot: `replace` and a restored history put the root under it, as a cold start's deep link does (`awayFromRoot`) |
| Pressing it | `navigator.back()`: `go(-1)`, or with nothing under it the root in its place (no new entry) | `dismiss()`, the platform's Back and the predictive gesture alike |

What a screen may still say:

- `.navigationBarBackButtonHidden()` (or `TopToolbar(…).onBack(none)`): this screen shows none even when pushed (an immersive reel).
- `.onBack(action)`: what Back does on this screen (a draft to keep, a step of a flow inside the screen). It is an interception, not a way to
  show a Back: in a stack, use it only on a screen that has a Back. Outside a stack (a dialog's or a sheet's own steps) it is the only Back there is.
- Content that must leave by itself (a "Go back" button of an empty state, a delete that closes the screen) calls `dismiss()`, which goes to the
  same place the drawn Back goes.

A screen that takes an `onBack: () -> Void` from its caller only to hand it to its toolbar is the wiring this rule removes. Mention dropped it
from every screen (29 files: the post, quotes, watch, hashtag, topic, trend graph, feeds, explore, search, profile, about, connections and the
signed-out page).

A page opened by its address (`/saved` typed in the bar, `/p/<id>`, `/@handle`) shows Back as the original's did, and Back goes to the stack's root
(Home): the route is not the root of its stack, so Bloom draws it, and with no history under it Back replaces the page with the root.

### The shell's menu on a root screen

What Back is to a pushed screen, the sidebar's menu button is to a root screen: the host draws it, the screen does not declare it. A shell that
opts in (`AppShell(menuButton: true)`, or `.rootToolbarLeading { … }` on what it holds) gives every root screen's top toolbar the control first
in its row; a toolbar that shows a Back does not draw it, one whose Back is hidden (`.navigationBarBackButtonHidden()`) does, and a sheet's, a
dialog's, a section's and a media's draw none ([the menu button](sidebar-tree.mdx#the-menu-button)).

| | DOM | Kotlin |
| --- | --- | --- |
| Who knows | the shell: the views it holds are built under `rootToolbarLeading` (`environment.ts`); a sheet resets it | the shell: `LocalRootToolbarLeading` (`Chrome.kt`); a sheet and a dialog reset it |
| Who draws it | every top toolbar built there that is not a sheet's or a section's or a media's, first in its leading row (`.bl-top-toolbar-root-leading`, `top-toolbar.ts`); a dialog takes it away as it gives its close; with a Back in the row the stylesheet does not draw it, under `[data-no-back]` it does | `TopToolbar`: `rootLeading` when it has no Back and no sheet's close |
| Where it shows | its own `.when` variant (a media query): below `md` under the reveal drawer, below `lg` under the overlay one | the same variant, the window's width |

It is the host's control, as Back is: a toolbar that holds only it gives way to an inner one with content (`data-toolbar="back"`).

The end of the row has its counterpart: `.rootToolbarTrailing { … }` on what a shell holds gives every screen's top toolbar inside, a pushed
screen's too, a control after the screen's own actions (an app's notification bell on every page and in the conversation). The DOM builds it in
`.bl-top-toolbar-root-trailing` at the end of the trailing row (before nothing: a sheet's close is never beside it, since a sheet and a dialog
draw none); Kotlin reads `LocalRootToolbarTrailing` and draws it after the toolbar's items. It is the host's too: a toolbar that holds only it
gives way as one holding only the menu button does. iOS accepts it and draws it not yet.

## 2. A top button appears and leaves with its context

A toolbar's items are views like any other: an item inside an `if` of `.toolbar { … }` (or `.toolbarLeading`) is there while its condition
holds, and the row keeps its layout for the items that are left. The conditions are the app's (signed in, the reader's own profile, the route in
front); the toolbar draws what it is given. Examples in Mention: the profile's bell and message buttons only for another reader's profile and
only with a session; Notifications' settings beside "Ask Alia".

The toolbar plays the change: an item that comes grows in from 0.7 and fades in, one that goes shrinks to 0.7 and fades out in its place, out of
reach, over 300 ms on `cubic-bezier(0.455, 0.03, 0.515, 0.955)` (the old kit's ScaleAndFadeIn and ScaleAndFadeOut). A screen's first build plays
nothing.

| | DOM | Kotlin |
| --- | --- | --- |
| Who plays it | a branch (`$switch`) drawn in the toolbar's leading or trailing row, or in a button group of it, as it changes (`presence`, `core.ts`; `itemPresence`, `top-toolbar.ts`) | an `if` with a plain condition and no `else` written directly in `.toolbar { … }` or `.toolbarLeading { … }`: the compiler draws it in `ToolbarItemPresence` (`Chrome.kt`) |
| The leaving item | the element, still, before the branch until it has gone | a picture of its last frame, keeping its room |

The DOM tells the chrome what a toolbar holds (`data-toolbar`: `none`, `back` or `content`), so a toolbar that is only Back gives way to an
inner one with content (one chrome, [screen and chrome](dom-web-app/screen-and-chrome.md) §1), and a toolbar that holds nothing keeps no row.

## 3. The bottom island folds with the FAB

The tab bar folds as the page scrolls, as the original's bottom bar did: down past the first 24 px of the page the glass island folds to its
glyphs (44 high instead of 62, 68 narrower, standing on its foot, the labels gone) and the FAB folds with it (it fades, shrinks to 0.85 and gives
back its room and the gap); scrolling up opens both, and at the top it is always open. A run under 3 px in one direction is not a change of
direction. The motion is 250 ms on `cubic-bezier(0.2, 0.8, 0.2, 1)`; the bare bar does not fold.

Keep the `BottomBar`, its action and the sidebar in the shell. Put the page stack or `TabContent(of:)` in the
content slot. A change of selection moves the indicator. It must never animate a second copy of the chrome.
For a finite set of sections with separate lists, `TabContent` keeps each visited list and its scroll position.
Use a navigation stack for individual items, so opening more items does not add tabs.

The panel reopens its folded bar when the selection is committed. On the web, tabs sharing one scrolling panel
keep a position per tab. A covered tab, a neighbouring pane and a horizontal shelf each own their own scroll.
Previewing a selection, updating an unread count or returning to the same route does not reset the viewport.

On the web, `.bottomToolbar(.tabsWithAccessory)` lets the entire row slide away under the bar's own `.accessory`.
The accessory keeps its width. The row stays open while a tab or its companion has keyboard focus.
When folded, both controls are inert. Scrolling up restores them. Reduced motion skips the transition.
An empty accessory, a shell accessory, Android and iOS keep the usual `.tabs` behaviour.

Use `ShellPanel(bottomToolbar: { … })` for a floating bar in a bounded panel. The panel
supplies a floating `BottomToolbar` and sets `inPanelToolbar` for its contents. `ThreadPanels`
uses this same slot independently for the list and the detail. `IslandRow` aligns the feet
of a growing field and its neighbours. A single control uses one glass surface, as does a
`ToolbarGroup` with several plain actions. The tab bar's accessory uses the same group
material. The web renderer takes the field height, inset action size and motion timing
from the portable composer tokens. A labelled tab row uses its own height.

Inside a web `PanelRow`, an overlay with `scope: "panel"` shares one grid cell with its reading
viewport. The panel measures its own toolbar, including an accessory or a growing editor. It puts
that space at the end of the primary scroll content or the bottom-anchored list body. The controls
receive input while gaps between islands let the reader scroll. `scrollEdge: "always"` keeps the
protective fade even at rest. An inset toolbar keeps a separate row.

| | DOM | Kotlin |
| --- | --- | --- |
| Folding | `bottom-bar.ts` (`foldOnScroll`, `data-minimized`), the document's scroll and a bounded host's main scroller; `.minimize(progress)` drives it instead | `BarFold` (`Chrome.kt`), a nested-scroll connection on the tab pages (`TabPages`): every vertical scroll of the page in front; a tab chosen opens it |
| The FAB | out of reach (`inert`) while folded | out of reach and of the accessibility tree while folded |

A screen whose own bar takes the tabs' place (`.bottomToolbar(view)`, a composer's own toolbar, §10) or that asks for `.hidden` hides both while
it is in front; the original listed those routes by hand (`/compose`), Bloom reads them from the screen.

## 4. The top toolbar and a docked strip are one bar

An automatic edge over artwork starts clear and reaches 65% coverage after 72 points of scroll.
An inset title keeps that same reading gradient, including when the tab strip is folded.
A layout that fits its viewport stays at rest. The fade occupies the last 48 points of the toolbar,
including when scrolled. Its coverage is strongest behind the controls. On the web an explicit opaque
RGB canvas on the scrolling root supplies the gradient colour. Otherwise the panel surface supplies it.
A docking row brings a single fill over the gradient during its final 12 points of travel.

The app bar at the bottom follows the active screen's theme even when drawn outside the navigation stack.
The overlay has one reading edge, even when a toolbar contains a tab bar. The measured height of the
controls reserves space at the end of the scrollable content. Rows can move behind the controls and the
last row can scroll clear. On the web the gradient covers the measured row and the toolbar gap above it.
Its peak opacity is capped at 62% and accounts for the glass veil. On Android the mask uses the bottom inset
plus 40 dp. A standalone bar paints the inverse of that curve. An inset footer occupies a separate row.
Bare and docked navigation keep their own presentation.

A screen's first sticky row (a profile's tab strip, Explore's tabs) docks under the top toolbar as the page scrolls. While it is docked the two
read as one bar: the toolbar's opaque fill and its edge follow the docked row, and a title with `.titleReveal(.onDock)` appears only then (the
profile's name by Back once its banner has scrolled away).

| | DOM | Kotlin |
| --- | --- | --- |
| The top chrome stack (ADR 0020) | the toolbar, the row pinned at `--bl-chrome-top` right under it (`.stickyIndices`) and top content (`.floatingContentAnchor()`), one per screen (`chrome-stack.ts`, `design-tokens/chrome-stack.ts`): the pinned strip and header share one fill; `--bl-chrome-stack` is its height | `ChromeStack` in `ScreenChrome` (`ChromeStack.kt`), the same derivation and cases (`runtime/conformance/chrome-stack.cases`) |
| `.titleReveal(.onDock)` | the title shows once the row docks | the same (`TitleReveal.onDock`) |

## 5. A screen in a sheet: the host draws its own control

A screen is drawn the same way whatever hosts it (the document, a Deck panel, the compact shell, a sheet): it declares its top toolbar (its title,
its actions, the app's menu first where the app gives one), its content and its bottom toolbar, and the host gives what scrolls it and its own
controls. A sheet's control is its close, the last control of the toolbar drawn in it, as Back is the first of a pushed screen's (§1). A screen
never takes a flag to know it is in a sheet, and draws no chrome of its own for one.

| | DOM | Kotlin |
| --- | --- | --- |
| Who knows | the sheet: it builds its content under `sheetDismiss` (`sheet.ts`) | `BloomSheet` provides `LocalSheetDismiss` (`Sheets.kt`) |
| Who draws the close | every top toolbar built in the sheet (`top-toolbar.ts`, `bl-top-toolbar-close`), after the screen's actions; it does not count as content (`data-toolbar`) | `TopToolbar` (`Chrome.kt`), after the trailing controls |
| What scrolls the screen | the sheet's body (`dialog.css`): the frame's gap is 0, the sheet pads nothing of its own, the screen is at least the body's height, so its top toolbar is the sheet's first row and its bottom toolbar at the sheet's foot, sticky in the flow | the screen's own scroller in the card; the sheet resets the stack's locals (status-bar edge, insets, pushed, underlay) so the screen is the sheet's, owes nothing to the system bars or the keyboard, and the sheet pads nothing (`LocalSheetHostsScreen`) |
| The grabber | the sheet's own bare toolbar, the strip alone, the panel's first row above the body; the screen's toolbar is the row right under it | the strip as the card's first row; the screen's toolbar right under it |
| Drag to dismiss | the strip and the screen's toolbar (off their controls), or a pull down from the body's top; a body scrolled away from its top keeps the gesture (`sheet-drag.ts`) | the card's drag (`sheetDragging`) |
| The page under it | locked while the sheet is open: the document's root and body take `overflow: hidden` (the offset is kept, the scrollbar's room padded), the backdrop takes no gesture and the sheet's scrollers contain theirs (`overlay.ts`, `dialog.css`) | the sheet is a window of its own (`Dialog`): its nested scroll never reaches the screen behind, and the screen's scroll state is not handed into it (`LocalChromeStack` reset) |

With `.dragIndicator(.handleOnly)`, the sheet gives dismissal to its grabber.
The user can drag it down or activate it as a button. A host without a dismissal
handle keeps the usual toolbar close. The toolbar can still show recent chats
and other commands. The sheet's accessible name (`.label`) is independent of its
visual title. For example, Gemies hosts its conversation this way in Ask Alia.

The native presenters read these options when they encounter the `.sheet` call.
Place `BottomSheet` directly in the content closure. Wrap the expensive body
in `Deferred` inside that sheet. A shared feature should own this whole call.

A sheet's or a dialog's header is that toolbar and nothing else ([ADR 0018](adr/0018-one-header.md)): a sheet's content that needs a title
declares `.topToolbar(TopToolbar(title).toolbar { … })` and draws no title row of its own; the grabber is the header's first row, and a dialog's
`.topToolbar(…)` is the same toolbar, ending with the dialog's close.

A content-sized Android sheet measures its toolbar and body together. A short screen fits its content.
A long one scrolls inside the available height. Explicit detents and full-screen presentations keep their
own height. When a sheet contains a further step with a toolbar `.onBack`, Android Back invokes that step
first. Returning to the sheet root restores its dismissal behaviour.

## 6. A toolbar over media

With `.topToolbarPlacement(.overlay)` the first view reaches the top of the screen, including the space behind the
status bar and camera cutout. The toolbar's controls and docked rows keep their safe area. Ancestor insets are preserved.
Use this placement for photo covers, album headers and players. A change in toolbar tone cannot move the content.
For a full-width still cover with `.tone(.onImage)`, Android uses light system glyphs over the shaded
photograph. The system follows the screen colour scheme when the toolbar gradient or dock covers it.
The contrast check reads the same stack state as the edge. An adjacent panel keeps its own contrast.

For video, `TopToolbar(…).tone(.onImage)` also adapts the controls' contrast. While a video of the screen is under the toolbar's row (it covers the line of the row's foot), the toolbar is only its glyphs,
white over the picture: its controls lose their glass, the edge effect (the blur, the veil) and a docked fill are gone, and a title that waits
for the scroll (`.titleReveal(.onScroll)`) is not there. Once no video is under it (the player has scrolled away), it is the toolbar it always
is: the glass, the edge, the title. A reel, whose pages are all videos, keeps it light. Mention's watch page (`.tone(.onImage).titleReveal(.onScroll)`)
and Clips (`.tone(.onImage)`) are the cases. While such a toolbar is over a video, in front and across the window's top, the browser's chrome (`theme-color`) is
the video's black, and the page's colour again once the video is scrolled past (`document-head.md`, *The browser's chrome*).

| | DOM | Kotlin |
| --- | --- | --- |
| Who knows | `watchMedia` (`top-toolbar.ts`): an IntersectionObserver whose root is the line of the toolbar's foot watches the screen's `<video>`s (found again as the content changes) and sets `data-over-media`; nothing runs as the page scrolls | each `Video` of the screen puts its top and bottom in the window in the screen's top chrome stack (`ChromeStack.media`); `TopToolbar` reads whether one covers its row's foot (`derivedStateOf`, so it recomposes only when that changes) |
| The look | `design-tokens/toolbar-media.ts`: white glyphs, the controls' glass layers and the edge at opacity 0, the title at opacity 0; the opacity changes over 200 ms (none under reduced motion) | `LocalToolbarOverMedia`: the controls draw no glass and a white glyph; the edge and an `onScroll` title follow one alpha, animated over 200 ms |
| `.titleReveal(.onScroll)` not over media | the title arrives with the scroll, over its first 20 px, on a scroll-driven animation (none without scroll timelines: the title is there) | the title's alpha follows the scroll over its first 20 |

A picture that is not a video (a thumbnail, a photo) does not count: the media is the screen's videos.

A toolbar that belongs to a piece of media rather than to a screen (a story's head over its picture: the author, the time, the sound and the
menu) is `TopToolbar(view).presentation(.media)`, written where it is drawn, in the flow as a section's toolbar is. It speaks for no screen:
no Back, no edge, no grabber, and it is not the sheet's header. Its title is the app's view as it is and its items keep their own look; it
ends with the close of the sheet or dialog the media is shown in (§5), drawn as the media's own controls are: the glyph alone, plain, white
over the picture. Its items follow the media under them (a story's sound for the item that has one) and change with it at once, not with
the toolbar's motion (§2). The DOM's `bl-media-toolbar`, Kotlin's `MediaToolbar` and SwiftUI's `MediaToolbar` draw it; BloomSocial's
story viewer is the case.

## 7. The islands' pieces

A toolbar's islands are glass buttons alone (a round island for a glyph, a capsule for words) and `ButtonGroup`s (one capsule, a hairline
between segments). Every app's toolbars and Bloom's video player (`Video(…).controls(.automatic)`, a floating `BottomToolbar` over the
picture) are built from the same pieces, drawn in the one glass material ([glass material](glass-material.md)).

**One material for commands.** A floating top toolbar supplies neutral glass
to a button with no declared style. The leading button, the persistent
control in `ToolbarActions` and its More menu inherit the same treatment
through stacks and conditional branches. A joined `ButtonGroup` supplies
its own shared glass. Use `.style(.solid)` for a deliberate primary action
and `ToolbarAction(destructive: true)` for destructive commands.

**One size rule.** A toolbar owns the preset for all its actions. A floating toolbar uses the
regular control size (36 under a fine pointer, 44 under touch). Back, a labelled action, a menu
trigger and a search field line up across panels. Declare a panel's persistent search field with
`TopToolbar().onBack(none).search(Search($query))`. The toolbar reserves the row and keeps it in
place while the panel scrolls. Declare sibling actions in `.toolbar { … }` and the toolbar supplies
the gap. When there is no title, persistent search occupies the space between the leading and trailing
actions. A collapsible search retains its action until expanded. The sidebar's floating action has its own size.

**Adaptive controls.** Set `.environment(adaptiveControls, true)` on the common ancestor of
the panels to reserve touch targets in the layout. On Android the regular target is 48 dp.
On the web it is 44 CSS px with a coarse pointer or a viewport below 768 CSS px. A wide
desktop with a fine pointer keeps its compact controls. iOS uses the system control sizes.
An inner scope can restore the default with `.environment(adaptiveControls, false)`.
A menu inherits the trigger's sizing even when its contents mount in an overlay.
The search field's icon and padding belong to its focus target. The action at the
end of the row stays a separate target while the keyboard is open.

**Gallery presentation.** Set `.environment(adaptiveGalleries, true)` once on the app or panel.
An unstyled `Gallery` then uses a window on a wide desktop or a full-screen cover on touch
screens. The presenting screen stays still beneath the dark scrim and blur. A solid dark canvas
keeps the controls readable when the system disables transparency or blur.

The viewer owns the visible `TopToolbar`. Its reading gradient starts at the window edge.
An album's title and counter are plain text over that gradient. Close and Share use the
screen's glass controls, row and safe insets. The presenting screen keeps its reading inset
until the photo returns. Its Back button, sheet controls and root actions stay on that screen.

An explicit `.style(.overlay)` selects the dark canvas, `.style(.page)` the plain themed page
and `.style(.adaptive)` the adaptive viewer, regardless of that environment preference.
Omitting the preference preserves the original dark canvas for unstyled galleries.

In touch layouts a plain toolbar title uses Bloom's 20-point title. An identity with a portrait,
capsule or status uses a 17-point semibold heading. A toolbar icon defaults to 24 and the
search field's magnifier to 22. A button's explicit `.iconSize` still takes precedence.
Tab labels use a full line at the current text scale. A folded tab retains the regular touch target.
The docked composer has a 52-point outer edge, with a 48 dp Android action or a 44 CSS px
web action centred beside the editor. While typing, the editor grows upwards and its last
line stays aligned with that action.

A centred toolbar first reserves each side's actual controls, including their insets and gaps.
It centres the title on the panel when space allows, shifts it away from a larger group when
needed, then truncates its text. This also applies to a right-to-left layout.

Outside a toolbar, a group chooses one preset from `.size` or the surrounding stack's `.controlSize`.
Each button uses that preset for its label, glyph and visible height, including buttons in child
views. A joined group has a hairline between its segments and no extra padding.

Use one `ButtonGroup` when the controls should share a single surface. A group sizes its icon and label
segments together, even when a child uses the compact icon preset. Set the size once on the group or
omit it to use the surrounding control size.

```swift
ButtonGroup {
  Button(playLabel).onPress { play() }
  Button(infoLabel).onPress { showDetails() }
  Button(icon: .shareForward, label: shareLabel).onPress { share() }
}
.size(.lg)
```

Use `.separated()` to give each control its own rounded surface and keep a shared size. Bloom uses
the toolbar gap between them. In an ordinary stack outside a toolbar each button can choose its own size.

```swift
ButtonGroup {
  Button(playLabel).onPress { play() }
  Button(infoLabel).style(.glass).onPress { showDetails() }
  Button(Icon(.shareForward)).shape(.circle).style(.glass).label(shareLabel).onPress { share() }
}
.separated()
.size(.lg)
```

When a menu replaces a control, its animation starts at the visible surface. On web and Android,
a joined group transforms as one capsule. In a separated group the individual button transforms.
Closing returns to the current position of that surface. The button remains the interactive trigger.
Menus presented by Apple use the system transition.

| Rule | DOM | Kotlin |
| --- | --- | --- |
| The control size where it stands | `--bl-group-h` defaults to `var(--bl-control-regular)` | `chromeControl` uses the group or stack size, defaulting to 44. A bottom toolbar's search plate uses 36. |
| A Button in a group | `:root .bl-button-group > .bl-button.bl-button` (and a menu's button): one preset and height, shared paint only when joined | a joined segment uses `ChromeButton`, a separated control keeps its own style |
| Held to it | `__tests__/button-group-segment.test.ts` (a rule for a Button in a group sets only the island's shares) | `tests/kotlin_toolbar_islands.rs`, golden `toolbar_island_of_one` |

| Piece | DOM | Kotlin | SwiftUI |
| --- | --- | --- | --- |
| A group at the floating size (36 under a fine pointer, 44 under touch) | `ButtonGroup(…).size(.floating)` (`bl-group-floating`), any group in a top toolbar | `ButtonGroup` (44 in floating chrome) | `ToolbarGroup` |
| A glyph segment: the Button's own square or circle at the group's control size, so a group of one is a round island | `Button(Icon(…)).shape(.circle)` in the group (Button's own `aspect-ratio`) | `ChromeButton` | a 44 square in `ToolbarGroup` |
| A menu's button as a segment (its trigger is the segment) | `.bl-button-group > .bl-menu-trigger` | `Menu(trigger = { ChromeButton(…) })` in the group | `Menu` in the group |
| A pill of words (a time, a count) | a `Text` in a `ButtonGroup` (`.bl-button-group > .bl-text`: 12 in, 14/500, tabular figures) | `GroupText` | `ToolbarText` |
| A switch as a segment, a glyph in its knob | `Toggle` in a `ButtonGroup` (36 by 20, knob 16), `.thumbIcon(glyph)` | `Toggle(…, thumbIcon = …)` in a group | the system switch |
| A badge on a glyph button ("4K", a count) | `Button(…).badge(text)` (`.bl-button-badge`, a layer of the button's cell) | `ChromeButton(…, badge = …)` (`ChromeBadge`) | `.bloomBadge(text)` |
| A segment the context leaves out | `hidden`: no room and no hairline (the line is drawn between shown segments) | an `if` | an `if` |
| A group the context leaves with no segment | no island: no room, no rim (`.bl-button-group:empty`) | an empty `Row` of no width | nothing |

## 8. The content's bottom inset is the host's

What scrolls under a screen's bottom toolbar ends where the toolbar starts, and the screen says nothing about it: the toolbar publishes its
height (`--bl-reading-bottom`, `measureReadingEdge`), the screen derives its foot (`--bl-chrome-bottom`: that height and the frame's gap),
and in tabs the composer stands the bare tab bar's room above the foot (`--bl-tab-bar`). A view that has to know where the content's foot
is reads those, never a measure of its own:

- the welcome deck (`SuggestionStack`): its snap rests run to where the last card stands the column's gap above the composer (`--deck-foot`);
- `.underlay(view)`: its view reaches that far under the page, so at the end of the scroll it still sits on the foot of what is in sight.

A host that draws no tab bar holds no room for one: a docked `AppShell` on a wide window (its bar is the compact width's) and a sheet. There
the composer stands at the panel's foot, as the original's `PageFooter` did. Gemies' Alia tab and Ask Alia's sheet are the cases.

## 9. What `bloom check` holds

The shapes this contract replaces are errors of `bloom check` in every package's own files (an app's and a library's, such as an
SDK's views; a dependency's are its own check's), so no app keeps a guard script of its own (`compiler/crates/lang/src/chrome.rs`,
`tests/chrome_rules.rs`). Whether a screen is pushed is read from the app's routes: the stack's roots are the tabs of
`NavigationStack(root:tabs:)` (or a `_tabs` folder's screens) and `app/index`, a screen that hides its Back
(`.navigationBarBackButtonHidden()`, a destination of the menu) is a root of its own, every other screen of `app/` is pushed, and so is
what it draws, not counting what it presents (a sheet, a dialog, a popover).

| Code | The shape | What to write |
| --- | --- | --- |
| B0520 | a Back made by hand: a button with a left-arrow glyph (not one with its right arrow beside it in the same stack: Previous and Next step through a sequence, a reel's stories, a table's pages); on a screen, a `.onBack` that only dismisses or hands on a callback, or a view that takes `onBack` only to hand it on | nothing: Bloom draws Back (§1). A sheet's or a dialog's own steps keep `.onBack`, and content that leaves by itself calls `dismiss()` |
| B0521 | the menu glyph (`Icon(.menuLine)`) on buttons of two views | one view for the app's menu button, used by every toolbar that leads with it |
| B0522 | the menu button on a pushed screen (Back and the menu together) | the menu on the roots only (the shell's: `AppShell(menuButton: true)`, §1); a view shared with a pushed screen takes its leading item from the root that draws it |
| B0523 | `.scrollEdge(…)` on a chain that declares no toolbar | the edge on the chain with `.topToolbar(…)`/`.title(…)`, or on the `TopToolbar` itself |
| B0524 | a row (`HStack`) of a close, back or menu glyph button beside a title-sized `Text` | `.topToolbar(TopToolbar(title).toolbar { … })` |
| B0525 | a close glyph button named Close outside a toolbar's items | the content's `TopToolbar`: in a sheet or a dialog it ends with the close (§5), a media's toolbar too (`.presentation(.media)`, §6); a × that removes something is named for it |
| B0526 | a sheet or a dialog whose content (through its stacks and the views it names) opens with a title `Text` and declares no toolbar | the title as the content's `TopToolbar(title)` (ADR 0018) |
| B0527 | an empty `ZStack {}` given a size and nothing to paint or press | the flow: a stack's gap, padding, Bloom's placement under an overlaid toolbar; a layer at a fraction of its stack (`.layerAlignment`); a pager that holds its far pages itself (`Pager($page, count) { index in … }`) |
| B0529 | a second line under a tab strip: a box holding an underline `Tabs` (the default style) that rules its own foot (`.border(…, .bottom)`), or the view right under the strip ruling its top | nothing: the strip's baseline is the one line under a toolbar and its tabs, docked or not (a floating toolbar draws none, joined to a pinned strip or not). A row that draws the rule itself edge to edge (a card's header) sets `.separator(.none)` on its strip |
| B0528 | an allow line that keeps nothing, says no why or names no chrome rule | remove it, or say why |

An exception stays in its file, on a line of its own, with why: `// bloom:allow B0520 B0527 the camera's own controls over its
viewfinder`. It covers that file's findings of those codes, and fails (B0528) once nothing in the file needs it. The cases so far: a camera's
controls over its viewfinder, a sidebar's slot that is no screen, an alert drawn as a `Dialog` until the DOM draws `.alert`, and BloomUI's own
dock and Deck panel, which draw the chrome.

## 10. The bottom toolbar's modes: one island that morphs

**A screen declares what it wants of the app's bottom toolbar; it never draws one of its own in its place.** The shell (the stack's tab bar, or
the bar an app draws itself with `BottomBar`) owns one toolbar for the whole app, built once and never mounted again, and morphs it as the
screen in front changes: `.bottomToolbar(mode)` with a `BottomToolbarMode` (`stdlib/Bloom/Navigation.bloom`). A screen that says nothing
is `.tabs`, a pushed one too: a post's detail or a profile pushed over a tab's page keeps the tab bar, as on Instagram and X. A full-screen
or immersive route declares it, `.bottomToolbar(.hidden)` (a camera, a composer, a viewer); a reel declares `.docked`. The route is the one
that knows, so nothing else lists it.

| The screen in front | The toolbar |
| --- | --- |
| a tab's page, or a screen pushed over it, that declares nothing | `.tabs` |
| a screen that declares a mode (`.hidden`, `.docked`, `.search(…)`, `.reply(…)`) | that mode |
| a screen with its own bar (`.bottomToolbar(view)`) | the bar in the tabs' place (`.hidden` under it); `{ tabs: true }` keeps the tabs |
| a sheet of the stack (`sheets:`), a full-screen presentation | `.hidden` while it is up |

| Mode | The island | The companion button (one slot beside it) | The page |
| --- | --- | --- | --- |
| `.tabs` | the tabs, the selected capsule; folds on scroll (§3) | the app's search (`.onSearch`) or FAB (`.action`) | ends where the toolbar starts (§8), resized live as it folds |
| `.tabsWithAccessory` | the web's glass bar folds down to its own accessory (§3) | folds with the tabs | follows the accessory's top edge |
| `.docked` | the tabs, open: they never fold while the screen is in front (a scroll that would fold them in `.tabs` leaves them), on the bar's glass | as `.tabs` | ends at the bar's top edge, exactly the room above the resting bar, and never changes size (a reel: the video stands above the bar, never under it, as Instagram's Reels but on our glass) |
| `.search(prompt, text:, onText:)` | a search field, focused, its prompt and words | close (×): the words cleared (`onText("")`) and the mode under it until the screen asks for search again; with `.onClose { }`, the screen's own, which decides what comes next (usually `.tabs`) | as `.tabs` |
| `.reply(placeholder, text:, onText:)` | a separate composer above the tab rail when there are destinations, otherwise the composer alone | Send beside the field when there are words, the rail keeps its companion | as `.tabs`; focused, the pill floats over it (no reflow) |
| `.hidden` | gone, sliding down and fading on the bar's motion: a full-screen route's | gone | takes the window's foot |

`.bottomToolbar(view, options)` (a screen's own bar: a compose screen's Publish row) stays, and is always in the tabs' place: the island gives
way to it (it was `.replacesBottomBar()`, removed; `{ tabs: true }` keeps the tabs under it, Gemies' chat composer over its tab bar).

**Shared foot.** The navigation toolbar and Reply share an inset measured from the complete stack.
The rail keeps its selection and folds with the active screen. Reply follows its top edge with an 8 point gap.
The rail yields width to its companion on small screens. The foot carries one background gradient across the
navigation and composer. Bare, docked and in-panel treatments may omit it.

**The morph.** One glass surface (Bloom's `.glass`, no shadow), one Button for every control. Between two modes the island's width, height and
corners move together and its content crossfades in the same cell (out over 120 ms, in over 180 ms after 70), on the bar's motion: 250 ms on
`cubic-bezier(0.2, 0.8, 0.2, 1)`, or at once under reduced motion. The companion button grows or shrinks in its slot as the island gives or
takes its room (8 apart). Laid out in flow from the first frame: a screen that opens in `.reply` shows the pill in its first paint, never the
tabs first.

| | DOM | Android | SwiftUI |
| --- | --- | --- | --- |
| The one toolbar | `.bl-bottom-bar` kept by the navigator (or the app's `BottomBar`), `data-mode` | `FloatingBottomBar` at the stack's root | `TabBarHost` at the stack's root |
| The mode in front | the navigator's slot of the screen in front, else `.tabs` (`.hidden` under a sheet of the stack) | `resolveBottomToolbarKind` (`BottomToolbarMotion.kt`) | `BottomToolbarGeometry.kind(for:)` |
| Search's close | `closeSearch` (`bottom-bar.ts`) | `BottomToolbarHost.closeSearch` | `BottomToolbarGeometry.closeSearch` |
| Its own words | `bloomWord` (`bloom-words.ts`), through the standard library's catalogs | `BloomWords` (`LocalizationExterns.kt`) | `String.common(_:)` |
| The morph | CSS transitions on its size and corners; the modes' content as layers of one grid cell | `updateTransition(mode)` | iOS 26: `GlassEffectContainer`, `glassEffectID` (the system's glass morph); before: `matchedGeometryEffect` |

**Who negotiates what.** No app glue: each part reads Bloom's channel and the others follow.

- The screen in front publishes its mode to the shell (the DOM navigator's signal, Android's per-route state, SwiftUI's preference); a bar
  the app draws itself (`BottomBar`) reads the same channel.
- A screen's declarations merge, whatever views say them: an app's foot bar around every screen (`.bottomToolbar(AppFoot, { tabs: … })`)
  and the screen's own `.reply(…)` inside it are one request. The mode is the one a view declares (the last one drawn on the DOM, the
  innermost chrome on Android, the deepest view on SwiftUI), never lost when the foot bar is drawn again; a bar of the screen's own takes
  the tabs' place under `.tabs` and `.docked` unless every such bar keeps them (the DOM's slot, Android's `ScreenToolbarRequest`, SwiftUI's
  `BloomBottomToolbarKey`).
- A bar that holds a full-screen route steps aside with the toolbar, so no app keeps a list of such routes: a screen's own bar while a view
  inside it declares `.hidden` (an app's foot bar around a composer), and a shell's footer (`scope: "panel"`, BloomUI's `AppShell` footer:
  a sign-in invitation, a live room's dock) while the screen in front of the app declares `.hidden` or a full-screen presentation is up
  (DOM `data-bottom-toolbar-aside`, Android `ScreenToolbarRequest.hiddenByAnother` and `BottomToolbarHost.innerAsksNone`, SwiftUI's
  `ScreenBottomToolbarDock`). A shell's own layer over the page (`AppShell`'s corner, "Scan to get the app") does the same with
  `.stepsAsideForFullScreen()` (DOM `data-full-screen-aside`, Android `bloomStepsAsideForFullScreen`, SwiftUI's
  `BloomFullScreenChannel`). A screen's own bar in the tabs' place is not `.hidden`: the footer stays over a compose screen's Publish
  row unless that screen declares `.hidden`.
- A bar never steps aside for its own screen's `.hidden`: a compose screen that declares `.bottomToolbar(.hidden)` beside its Publish row
  keeps the row (the toolbar and the shell's footer go), in whatever order the two are written. The same on every platform: Android's
  chrome holds the chain's mode and its bar together, and the DOM's and SwiftUI's compilers apply a chain's own modes outside its own bar
  (the nearest one after them), so only a view inside the bar (another screen, an app's foot bar's content) declares what is inside it.
- The toolbar publishes its live inset (its height and gap as drawn, folding and morphing included): the DOM's `--bl-bottom-bar-inset` on
  the document, Android's `LocalBottomToolbarInset`, SwiftUI's `\.bloomBottomToolbarInset`. A full-height page or pager sizes from the
  content area it is given (flex, never a measure in script), so it follows the fold in the same frame; under `.docked` the bar never folds,
  so the page is the room above the resting bar and keeps its size. The content's safe area at the foot (`.safeAreaPadding(.bottom,
  .content)`, a reel's caption) adds nothing while the toolbar holds the page's foot (`.tabs`, `.docked`, a field: the page already ends at
  its top edge, over the device's safe area), so nothing is padded twice; while it holds none (`.hidden`, a screen's own bar in the tabs'
  place) it is the device's, as `.safeAreaPadding(.bottom)` always is (the DOM's `--bl-content-foot`, 0 while `--bl-bottom-bar-inset` is
  not; SwiftUI's `\.bloomBottomToolbarHoldsFoot`; Android's content safe area is the larger of the device's and the chrome's foot, the
  toolbar's room, under which the page runs).
- The keyboard's inset lifts a focused field mode (search, reply) 12 above the keyboard; the island keeps its height.
- A full-screen presentation (`.fullScreenCover`, `Gallery`, a `BottomSheet` sized `.fullScreen` such as the stories viewer, a video in
  full screen) hides the toolbar while it is up, through the same motion as `.hidden`, and gives it back as it closes.
- The accessory (`.accessory`, a mini player) docks above the island in every mode but `.hidden`, and moves with it. A view the app
  shows from anywhere (`BottomAccessory.show(id) { view }`: CallUI's minimised call) is drawn there by whatever bar the app has, the
  stack's tabs or its own `BottomBar`, in place of the bar's own accessory while it is up (the one shown last in front), and its room is
  the page's too (DOM `bottom-accessory.ts`, Android `ShellAccessories`, SwiftUI `BloomShellAccessories`).
- The toolbar's own controls say Bloom's words, never an English literal: Close (×), Send, Expand, and its search's name when the app gives
  none, are `bloom.close`, `bloom.send`, `bloom.expand` and `bloom.search` of the catalogs every build registers in the languages the app
  ships (`runtime/assets/strings.json`, `String.common`), read in the reader's language and again when it changes, English where no catalog
  has them. The standard library's `String.common` is compiled only into an app that names it, so each runtime reads the same keys itself
  (`compiler/crates/lang/tests/common_words.rs` holds them to the list).

**The reply composer** (measured on Threads, drawn with Bloom's glass and Button, the theme's tokens):

- At rest: a pill 48 high, fully round, 8 in from the window's sides, above navigation or 22 above the gesture area when standalone; inside, the reader's avatar (24, 12 in from the
  pill's start), the placeholder, then the actions (`.action(icon, label) { }`, Gallery and GIF) and Expand (↗, `.onExpand`) at its end.
- Focused (a tap: in place, no sheet, no push): the avatar goes and the words start at the inner edge, the band behind the toolbar goes so the
  pill floats over the page (which does not reflow), the keyboard rises and the pill rides 12 above it at the same height.
- With words: the actions go and Expand stays; Send comes in the companion slot (a 48 circle, an up arrow, 8 from the pill), the pill giving it
  its room. Several lines grow the pill upward from its foot, to 4 lines (about 92), its corners 24 once it is more than one line; Send stays
  centred on it. Empty again, Send goes.
- Expand runs `.onExpand` with the words (the app's full composer). Back with no words closes the keyboard and the pill goes back to rest.
- **A window whose shell draws no bar** (BloomUI's `AppShell` from `md` in the compact page, from `lg` beside the columns, or an app that
  gives it no `bar`): the reply stands at the main panel's foot, as the original Mention's post page held its composer at the main column's
  foot at every width. The shell draws it there (`ShellMain`'s `PanelReply`: `BottomBar().inPanel()`, web only; Android's stack draws its
  one toolbar at every width), above the panel's action and footer, only while the screen in front declares `.reply(…)`; in every other
  mode it is none and takes no room (the tabs are the sidebar's there), and it publishes no page inset (`--bl-bottom-bar-inset` stays the
  app's bar's). A Deck's own columns publish nothing to the app's toolbar, so a post opened in a column has no reply at its foot.

## 11. What is not done

- The islands' pieces of §7 are the runtimes' own: the language has no `.badge` on a `Button` nor `.thumbIcon` on a `Toggle` yet.
- The sheet's close is labelled "Close" on both runtimes (the Dialog's own close is too): there is no modifier to name it in the reader's language yet.
- Kotlin's standalone `BottomBar` (one embedded in a screen, not the stack's tab bar) does not fold, and Kotlin has no `.minimize(progress)` (§3).
- `BottomBar(…).inPanel()` (§10) is the DOM's alone: Android's and SwiftUI's stacks draw their one toolbar at every width, so BloomUI's
  `PanelReply` draws nothing there, and Kotlin and SwiftUI read no `.inPanel()`.
- On Kotlin an `if let`, an `if` with an `else` or an `if` inside a group of the toolbar draws its items at once (§2): what it proved would not hold
  while the leaving item plays out. Neither runtime eases the room an item gives or takes: the row takes its new layout at once.
- Over media (§6), Kotlin takes the controls' glass away and gives it back at once (the edge and the title fade); the DOM fades the glass's layers too.
  Neither runtime counts a picture that is not a video, and Kotlin's has been compiled, not yet seen on a phone.
