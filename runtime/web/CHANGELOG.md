# Changelog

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
