# Changelog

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
