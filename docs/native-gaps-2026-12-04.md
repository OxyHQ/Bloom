# What the native Gemies app still works around (2026-12-04)

The gaps that Gemies (`docs/native-migration.md`, "Huecos de Bloom") and Oxy
(`docs/auth/bloom-native-gaps.md`, G1 to G10) found in the standalone native build, with what this
branch closed and what it did not. A closed gap names its commit and its test; an open one has its
smallest reproduction and the shape of the fix, so the next person starts from it.

## Closed

| Gap | What changed | Tested by |
| --- | --- | --- |
| Gemies 2: `bloom build android` does not link `Storage` | The app links every standard-library module it imports that the Android runtime has Kotlin for (`android::links_std`), not JSON and HTTP alone. | `standalone_projects::the_android_project_links_the_standard_library_the_app_imports`; Gradle compile |
| Gemies 1 and 3: no theme, scheme or colour for the whole app | `.colorPreset`, `.seed` and `.colorScope` draw a `ColorScope` (a value of the app, such as the person's accent and appearance, is a `ColorPreset` and a `ColorScopeMode?`); the root view of `App` also sets the system bars through the generated activity. `MainActivity.kt` is not rewritten. | `kotlin_color_scope.rs` (4 tests); Gradle compile |
| Gemies 8: `.onBack` takes the predictive gesture from the `NavigationStack`, and a stacked route draws no Back | On a stack's screen `.onBack` is a predictive handler of that screen (it follows the finger, then runs the action; an action that does not take the screen away brings it back); the stack provides `LocalBackInFront`; a pushed screen draws Back itself unless `.navigationBarBackButtonHidden()`. | `kotlin_on_back.rs`; Gradle compile. **Not run on a device or an emulator.** |
| Gemies 4 and Oxy G1: the workflow calls `--target native`; no `<permission>`, `<queries>` or `App(permissions:)` in the native manifest; no release-key guard | `--target native\|react-native`; `App(permissions:, declaredPermissions:, queries:)` written by both manifests; a `--store` build of an app that declares permissions needs `BLOOM_ANDROID_CERT_SHA256`. The contract is in `docs/bloom-toolchain.mdx` ("The store release and the ecosystem key"). | `android_manifest.rs`, `package.rs`, `standalone_projects.rs`; a real `--store` build (R8, ABI splits, certificate pin) |
| Oxy G4 (Android): a `.native` target's Kotlin is not wired | Its `.kt` and `.java` files are copied into the app's sources. | `standalone_projects::the_kotlin_of_a_native_target_is_copied_into_the_application`; Gradle compile |
| Oxy G3: a package imports the modules of another by `path:` | `.package("OxyCore", path: …)` and `import OxyCore`: the checker reads the dependency's modules (`modules::path_modules`), `bloom-native` compiles the ones the app imports into the program and `bloom build android` copies the Kotlin of the dependencies' `.native` targets. | `tests/path_dependencies.rs` (5 tests); Gradle compile of a generated app over a library with a `.native`, and of an app over Oxy's `OxyCore` (see Open: `Concurrency`) |
| Gemies (after G3): `bloom build android` does not link `Concurrency` (`Unresolved reference 'Task'`, 16 errors in OxyCore) | `Concurrency` is linked as `Storage` is (`android::links_std`): its `Task`, `TaskGroup`, `AsyncStream` and `sleep(for:cancellation:)` are Bloom over the base runtime's `ConcurrencyExterns.kt`. `AsyncStream<Int>.make()` (a static function of an applied generic type) is called as `AsyncStream__make<Long>()`, not `AsyncStream.make<Long>()`. | `standalone_projects::an_app_that_uses_task_links_concurrency`; Gradle compile of an app over Oxy's `OxyCore` and `OxyDeviceSession`, and of one that uses `Task`, `TaskGroup`, `AsyncStream`, `Regex`, `Logger`, `Date().formatted()`, `Pasteboard`, `KeyValueStore`, `URL` |
| Gemies 20 (first part): `ForEach(xs) { x in … }` in a view is `this expression as a view is not supported` on Kotlin | A builder's `ForEach(items) { item in … }` is the `for item in items { … }` the checker already lowers it to (each pass draws its views). | `tests/golden/view_for_each.{bloom,kt}`; Gradle compile |
| Gemies 19: `.safeAreaInset(.bottom, view)` compiles and fails in Gradle (`No parameter with name 'safeAreaInset' found`) | A `ScrollView`'s `.safeAreaInset(edge, view, spacing)` pins the view at the edge (above the screen's chrome there) and insets the content by its measured height and the spacing (`ScrollView(insetEdge:, inset:, insetSpacing:)`). On any other scroll, and `.safeAreaBar`, it is reported when the file is emitted, not by Gradle. **Not run on a device.** | `tests/golden/scroll_safe_area_inset.{bloom,kt}`; Gradle compile |
| Found with the display nodes: `(cond ? A : B).font(.headline)` on Kotlin wrote the chain as calls on the conditional (`(if …).font(…)`), which does not compile | A modifier chain on a conditional view is each branch's own, as it reads. | `tests/golden/view_conditional_modifiers.{bloom,kt}` |
| Gemies 18 (all but the composer) and 24: the Kotlin backend does not draw `EmptyState`, `Skeleton`, `SkeletonGroup`, `Badge` or `Chip`; `robot2` is not in the set; an icon cannot be written where a modifier takes one (`.icon(.robot2)` is `B0212`) | The five nodes are drawn (`ui/Display.kt`) with the options listed in `changes/compiler-kotlin-display-nodes.md`; the rest of their options are reported when the file is emitted. `.icon`, `.activeIcon`, `.trailingIcon` and `.primaryAction` take a glyph by its name. `robot2` and `robot2Fill` were already in the set (`Icons.robot2`): a golden holds them. **Not run on a device; the DOM draws none of them yet.** | `tests/golden/display_nodes.{bloom,kt}`, `view_alias_node_name.kt`; Gradle compile |
| Gemies 18 (the composer) and the known Alia composer bug (`controlSize` 36 and `outerDiscSize` 44 made the main button larger): `ChatComposer` is not drawn on Kotlin | `ChatComposer($draft, { onSend, onMicPress, placeholder, maxLines, autoGrow, disabled })` is the compiled composer (voice, field and send as discs of one size, the microphone taking the send's slot while the draft is empty). The sizes come from one source (`ComposerBar.bloom`: `outerDiscSize = controlSize + 2 * capsuleInset`, `controlEdge`, `outerDiscEdge`) and every circular control of a bar takes the bar's edge. **Not run on a device. `CompactComposer`, the banner, attachments, suggestions and voice recording of the React Native `ChatComposer` are not drawn; the DOM reports `ChatComposer` (it draws `Composer`).** | `composer_backend::every_circular_control_of_a_bar_has_the_bars_one_edge`, `…::chat_composer_is_the_same_compiled_composer_with_its_own_option_names`, `tests/golden/chat_composer.{bloom,kt}`; DOM `composer.test.ts` geometry; `src/__tests__/composer-bar-geometry.test.ts`; Gradle compile |
| Gemies 1 (last part) and 26: nothing in `.bloom` can say the device must not vibrate | `.haptics(Bool)` is an environment value of the language (spec `modifiers.haptics`, `Node.haptics`): React draws Bloom's `BloomHapticsProvider` around the view, Kotlin a `BloomHaptics` scope that every vibration of the runtime (the long press, the selection tick and the material's press) asks, SwiftUI `.environment(\.bloomHapticsEnabled, …)` (`HapticModifier` already read it), and the DOM nothing (the web has no haptic: `m$haptics` returns the node). A value of the app (the person's setting) or a literal; `true` is the default again for a view inside one that said `false`. **Swift was emitted, not compiled; nothing was run on a device.** | `haptics-modifier.test.tsx` (React), `kotlin_haptics.rs` (Kotlin and Swift emit, every vibration behind the scope), `dom.rs::haptics_is_a_modifier_the_web_has_nothing_to_draw_for`; Gradle compile |
| Gemies 5, 6, 7 and 9: the DOM build needs `bun install` for `@oxy.so/bloom-language/text`, reaches React through `KeyValueStore`, ignores `X.web.bloom` and does not register the `Resources/Localizable` catalogs | The DOM build resolves `@oxy.so/bloom-language/text` to the compiler's own copy (`.bloom/dom/text/`, no symlink, no `node_modules`); the build already took a `.web.ts` file for its fork's place (`native-storage.web.ts`: the stores keep their values in `localStorage`) and a native module's TurboModule spec is now `null` there; a reached `X.bloom` is read from its `X.web.bloom` alternative; the catalogs are registered (they already were in this branch: held by the test). | `standalone_web::a_dom_build_resolves_the_text_helpers_the_stores_the_alternatives_and_the_catalogs_by_itself` (an empty directory, no `node_modules` above it) |
| Gemies 25: the app's version is a copy that a script compares with `Package.bloom` | `Bundle.main.version` and `Bundle.main.build` (stdlib `Bundle.bloom`) are what `App(version:, build:)` declares: Android reads its manifest's `versionName` and `versionCode` (which the build writes from the same declaration; `1.0.0` and `1` when the package declares none), the DOM build's entry hands them to the runtime (`__bloomApp`). A React Native / library build with no host has `0.0.0` and `0`. | `standalone_web::the_dom_build_gives_the_app_its_version_and_build`, `tests/golden/bundle_version.{bloom,kt}`; Gradle compile |
| Gemies 35: `HTTPClient` has no streaming (a chat turn is server-sent events) | `HTTPClient.stream(method, path, json:, cancellation:) { chunk in … }` and `.streamLines(…) { line in … }` hand the body to a closure as it arrives and return the status and headers when it ends: Kotlin (`HttpURLConnection` through a UTF-8 reader, closed when the call is cancelled), the web (`fetch`'s body stream, decoded as a stream so a character is never split; a `fetch` with no stream body, React Native's, gives the whole body as one chunk). A status outside 200–299 is an `HTTPError` with its body and no chunk. `Task.signal` in a Kotlin `.task` is no signal (the coroutine's cancellation stops the request) and `await Task.cancellation` waits for it. The API is closures, not an `AsyncSequence`: the language has no `for await`. | `tests/jvm/http-stream` (`PROGRAM=http-stream bash crates/native/scripts/jvm-programs.sh`: a real socket, a character split across writes, lines across chunks, an error status, cancellation closing the connection), `test/stdlib-http-stream.test.ts` (the web's, the same four); Gradle compile |
| Gemies 34 (the chat's nodes): the Kotlin backend does not draw `MessageBubble`, `TypingBubble`, `Markdown` | `MessageBubble("incoming" \| "outgoing", "text" \| view).groupPosition(.single \| .first \| .middle \| .last)`: a bubble of at most four fifths of the width, the sender's lower corner cut on the last of a run, a web address in the text a link. `TypingBubble().label(…)`: three dots in turn. `Markdown(source).size(.sm \| .md \| .lg).streaming().onLinkPress(open)`: headings, paragraphs, bullet and numbered lists (nested), quotes, rules and fenced code blocks with their language; strong, emphasis, strike, code, links; a text still arriving closes what it left open (a fence, `**`, a code span). Reported when the file is emitted: a bubble's `.mediaFit`, `.tail`, `.metaOverlay`, `.senderTint`, and `.codeBlock` on a `Markdown`. **Not drawn: `ChatEmptyState` (`EmptyState` draws a chat's empty state), `InlineMarkdown` (inside a `Text`, which has no run source for it). Not run on a device.** | `tests/jvm/MarkdownConformance.kt` (`scripts/markdown-conformance.sh`: blocks, spans, escapes, streaming), `tests/golden/chat_nodes.{bloom,kt}`; Gradle compile |
| Gemies 37: a `VirtualList` under other views in a screen's stack hangs the app (`Vertically scrollable component was measured with an infinity maximum height constraints`) | The runtime's `VirtualList` is lazy only where it has a height; in a view that scrolls (a screen's stack) it is a column of its header, rows and footer as long as they are (every row composed, `.onEndReached` once per length), so the screen is the one scroller. A chat that wants virtualised rows keeps the list as the screen's root view. **Compose was not run (no device): the source is held to the rule and the project compiles with Gradle.** | `kotlin_virtual_list_in_screen.rs`, `tests/golden/virtual_list_in_screen.{bloom,kt}`; Gradle compile |
| Gemies 34 (`AgentAvatar`): the creature avatars of the gemies | `AgentAvatar({ preset: "blue_beret" }).size(.xl).label(…)` draws the preset's still portrait: Bloom's own renderer (`renderAgentAvatarSvg`, the SVG a server draws an avatar with) run by `scripts/generate-agent-portraits.mjs` for each preset (9: `legacy` is a saved default, not a preset an app names), written as the clipped, filled paths `AgentPortraits.generated.kt` holds and `AgentAvatar.kt` draws on a canvas. **Only a preset in its own look: a character that paints a part (`color`, `eyes`…), `.mood`, `.paused` and `.interactive` are reported when the file is emitted, and the avatar never animates (the live renderer, `VectorCharacterAvatar`, is 7000 lines of React and animation that is not ported); a character built from parts needs the vector assets (6 MB) in Kotlin. Not run on a device.** | `agent_portraits_fresh.rs` (regenerated is committed), `tests/golden/agent_avatar.{bloom,kt}`; Gradle compile |
| Gemies 34 (the rest of the chat's nodes) and the composer's parts | `Text(InlineMarkdown(source).streaming().onLinkPress(open))`: the spans are the runs of the text. `ChatEmptyState({ title, description, notice, illustration, action })`: an `EmptyState` with the notice's pill (the title defaults to "No messages yet"). `ComposerBanner("reply" \| "edit" \| "forward" \| "note", title, { preview, onClose, closeLabel }).tint(color)`, `SuggestionList("mention" \| "command" \| "emoji", rows, { onSelectSuggestion }).activeIndex(i)` and a `ChatComposer`'s `banner`, `attachments` + `onRemoveAttachment`, `suggestions` + `suggestionKind` + `onSelectSuggestion` options (stacked over the bar): the rows and files are the app's own structs, their fields `id`, `label`, `handle`, `description`, `emoji`, `group`, `disabled` / `id`, `name`, `caption`, `progress` taken by name, and the app's handler gets its own struct and the index. **Not drawn: `CompactComposer` (its maxLength counter, expand control and avatar are not the portable composer's), thumbnails of an attachment or a mention (tiles show a glyph or the first letter), a suggestion list's `.size`, `.loading` and `.presented`, an `InlineMarkdown`'s `.plainRun`, `.linkView` and `.suffix`; the DOM draws none of these (a `ChatComposer` is `B0960` there). Not run on a device.** | `tests/golden/{inline_markdown,chat_empty_state,composer_parts}.{bloom,kt}`; Gradle compile |
| Gemies 36 (numbered 37 in their note): a `let` of an optional type assigned in the `init` does not compile on Kotlin (`'val' cannot be reassigned`) | A `let` optional is not given `= null` in a class that has an `init`: the `init`'s assignment is its one (a `var` optional still starts as none). | `tests/golden/class_optional_let.{bloom,kt}`; Gradle compile |
| Gemies 33 and 38: `bloom test` cannot load a module that imports a package on disk (`Cannot find module '../../../sdk/bloom/…'`), the DOM build does not build one, and `bloom-native emit` loads every module of one | The TypeScript lane (the web build and `bloom test`) builds the library's modules with the app's, each file at its path from the nearest directory that holds the app and the library, so the relative imports the compiler wrote between them name the right files, and nothing is written into the library. `bloom-native emit` loads the modules of a library that the program imports, as `bloom build android` did. | `path_dependencies.rs` (`the_dom_build_takes_the_modules…`, `bloom_test_loads_a_module…`), `kotlin_path_dependency.rs` |
| Gemies B0813: a package named like the app is refused with `is also a package dependency` | The label of a path dependency is the app's to choose (modules are imported by their own names), and the error says so: `` `X` is both a target and a package dependency `` with both spans and `call it something else (.package("XKit", path: …))`. No alias is allowed: one name meant two things in `dependencies:`. | `path_dependencies::a_package_on_disk_named_like_a_target_says_how_to_name_it` |
| Gemies 10 and 21 (the DOM's `NavigationStack`, `.title`, `.toolbarLeading`) | `NavigationStack(root:, …) { route in … }`, `push`, `replace`, `dismiss`, `href` on the web: a stack of screens over the browser's history (`src/dom/navigator.ts`, which the bundle takes in place of the standard library's React `./routing`), each pushed screen at the path of its case (`/c/42`; the first case is `/`, an Optional last value may be left off), so the back button, a reload and a link land on a screen (a link opens its screen over the root). The build gives the entry the route table of the `Routable` enum its `NavigationStack` names. A pushed screen that has a `.title` draws Back in its top toolbar unless it has its own `.onBack`. `.title`, `.toolbarLeading`, `.toolbar` and `.backLabel` on any view already drew the DOM's top toolbar (Gemies' note predates it). **Tabs: see the next row. Not yet: `sheets:` are pushed like any route (no sheet presentation of a route in the DOM); a route's path is the case's, the app's `href` for a screen of the web app (`/agents/<id>`) is the same only when the case is named so.** | `dom/__tests__/navigator.test.ts` (jsdom: paths both ways, push, replace, back by the browser, a deep link), `standalone_web::the_dom_build_draws_a_navigation_stack_over_the_browsers_history` |
| Gemies 41 (the composer's field did not take focus on Android) | A bottom toolbar with the default keyboard policy (`hide`) was removed from the tree on the frame the keyboard rose, and the keyboard rises because the toolbar's own field took focus: the field lost its focus (and the IME) on the same frame, so a touch showed nothing, `uiautomator` saw `focused="false"`, and nothing could be typed. A `TextField` or `ChatComposer` in `.bottomToolbar` (all three, any screen with `.bottomToolbar`) was affected; the same field in the page's body was not. Now the toolbar rides above the keyboard (as `follow` does) while focus is inside it, and goes back to hiding with it once focus leaves. Reproduced and fixed on an API 35 emulator. | `crates/native/scripts/composer-focus-device.sh` (emulator: focus, keyboard up, field above it, typing arrives); not part of `cargo test` |
| Gemies 10 (the DOM's `Tabs` bar) | `NavigationStack(tabs:, action:)` on the web: the tab bar (Bloom's `BottomBar`) under the page, a tab is the stack's one screen (choosing it replaces the page and the address, so back leaves the app's tab), the bar's `action:` is its FAB that pushes its route, and a pushed screen covers the bar. The titles are values (a localized title works); the icons are the literal names the build imports from Bloom's set, outline and the filled one for the selected tab (a computed icon name draws `info`, and a name not in the set fails the build). | `dom/__tests__/navigator.test.ts` (jsdom: bar, switching, action, bar covered, a link to a tab), `standalone_web::the_dom_build_draws_the_tab_bar_with_the_glyphs_of_its_icons` |
| Gemies 10 (the DOM's `.colorPreset`, `.seed`, `.colorScope`: B0960) | The view and what is inside it drawn in a colour scheme (`color-scheme`) and a recipe of its own. A preset or a seed is solved **where the page runs, by Bloom's own engine** (`paint-engine.generated.js`, the module the React host reads, bundled whole by `generate:dom`) and the same `domStyleParts` that bakes the page's stylesheet: the scope's variables, and the paints baked from them (a surface's depths, dialogs, menus, every button style and tone), under `[data-bloom-scope=…]`, added to the page once per palette. So any of the 65 presets, a computed one (the person's accent read from storage) or any colour works, and an app that names none carries none of the engine (a plain page: 17 KB; one with a scope: 134 KB minified). A theme on the app's root view is the page's too (`<html>` takes it: the background and what shows past the view). Measured in Chrome headless: `.colorPreset(.teal)` repaints the page, the text, the filled button and the dark-scope text; baking per preset into the repo was not an option (about 230 KB of paints per preset, 15 MB for the 65). **Not yet: the scheme of a scope does not reach the paints that are only `:root` dark rules (a few shadows); the page's surface ladder under a scope starts from the scope's background.** | `dom/__tests__/theme.test.ts` (jsdom), `standalone_web::the_dom_build_draws_a_views_colour_preset_scheme_and_seed`; Chrome headless screenshots of a teal scope |
| Gemies 46 (a pushed screen is clipped at the system bars) | `PushedLayer` padded the navigation bar's inset around the whole screen, so a scroll stopped at the gesture bar's edge (the strip showing the page's colour) where a tab's page runs under it. A pushed screen is now edge to edge like a tab's: no padding of the bar, and the scroll keeps its last row clear of it (`LocalChromeInsets`); a screen's own bottom toolbar clears the bar itself. The top was already the page's own: a screen with a top toolbar (`.title`) runs under the status bar and the toolbar blurs over it; one with none sits below it, as SwiftUI's safe area does. Sheets keep their navigation bar padding (a panel risen from the bottom). | `crates/native/scripts/edge-to-edge-device.mjs` on an emulator (rows pass under the bar mid-scroll, the last row rests clear of it); not part of `cargo test` |
| Menu and select present as a bottom sheet (owner, 2026-12-05) | `Menu` and `SettingsSelect` drew a detached bottom sheet with a handle. They are now a glass panel anchored to the control (`AnchoredMenu.kt`), grown from it, closed by Back, a press outside or a row; a select checks its current choice; more than 12 choices stay a sheet, and `.menuStyle(.sheet)` (a third value of the spec's `menuStyle`, on `Menu` and `SettingsSelect`) asks for the sheet by name. **The glass menu engine (`GlassMenuOverlay`) is connected to the host from 2026-12-05 (stages 1 and 2): `Menu` is that menu on API 33 and up, the anchored panel below it. `SettingsSelect` is on it too (stage 3): the current choice checked, Back closes it, a long list or `.menuStyle(.sheet)` stays a sheet. `Submenu` too (stage 4): a row that opens its rows in place of the menu's; a device without the lens draws them as a section under the title.** | `crates/native/scripts/menu-device.mjs` (emulator), the `menu-open` case of the parity harness |
| Alia's welcome deck does not move on the native app (`SuggestionStack`) | A node of its own on Kotlin: `SuggestionStack(cards, { greeting:, subtitle:, onSelect:, onReadingChange: })` over the app's structs (`id`, `title`, `body`, `actionLabel`, an `icon` they may leave out). It draws what Bloom's RN `SuggestionStack` does: the greeting over a stack of which two edges show, the first scroll unfolding the cards as the page moves (snapped to its two ends until the deck is open), then the page scrolling through the open cards, a press on the cover opening it (a single card is selected at once), the covered cards out of the touch and the accessibility tree, the first action focused when the deck has opened, stepped (not animated) motion when the device's animations are off. The motion numbers are `motion.ts`'s, held by a JVM program. The app's own parts take the place of the defaults, as the island's compiled ones do: `heading: { WelcomeHeading(…) }`, `summary: { card in WelcomeSummary(…) }`, `detail: { card, choose in WelcomeDetail(…, onSelect: choose) }` (the SDK's `WelcomeDeck` views, over the app's own card type), and the folded deck is centred between the bar and the footer while the keyboard is up (`keyboardDeckOffset`, `motion.ts`'s). **Not yet: the DOM (`SuggestionStack` there is B0960); the keyboard's centring is held by the JVM program and not yet watched on a device.** | `tests/golden/suggestion_stack.bloom`, `scripts/suggestion-stack-conformance.sh` (25 checks against `motion.ts`), the `suggestion-deck` case of the parity harness, with the SDK's own welcome parts, its toolbar and composer, against `gemies-bienvenida-web-abierta.png` (the design as it stands; the 02:55 captures `gemies-alia-tarjetas-*` are an earlier design): the open deck differs in 44.9 % of pixels (mean error 13.9 %): cards 36.8 %, toolbar 88 % (the design's greeting sits in it, the case's title does not), composer 64 %. The cards agree in structure (title and glyphs on one row, body, a full-width neutral action, the gaps) and differ in the text (Roboto where the design has Inter, so lines wrap elsewhere), the focus ring on the first action, a glyph row of three emojis the fixture has one of, and a page colour (the design's ambient field over the content area) |
| Oxy G5: two `?.` bindings in one `guard` break the TypeScript | The in-place clause closed one parenthesis too many (and the await form one too many). | `guard_optional_chain.rs` (fails without the fix) |
| Oxy G6: a struct with no fields and an explicit `init() {}` | `self` is the `data object`. | `kotlin_empty_struct_init.rs`; Gradle compile |
| Oxy G7: `error as? HTTPError` never matches on Kotlin | `as?` goes through the type's `cast`, as `catch let e as HTTPError` does. | `kotlin_error_cast.rs`; Gradle compile |

"Gradle compile" is `gradle :app:compileDebugKotlin` of the generated project of a package that uses
the feature (Gradle 9.4.1, JDK 17, SDK 37, offline).
| The composer's slots (owner, 2026-12-05: the power control inside the composer, Alia's voice button) | `Composer($draft, { layout: "pill", expandOnFocus: true, modeControl: …, leading: …, trailing: …, emptyAction: … })` and the same on `ChatComposer`: views of the app held as composable lambdas by the one compiled composer (`PortableComposer.bloom`). `modeControl` sits beside the add button, in the card the field expands into on focus; `emptyAction` takes send's place while the draft is empty and the microphone stays beside it (React's `composerAction`, `emptyWithMicrophone`). A view of the app in a slot is written as a view (a `struct` or a `func`): the options are a record, whose fields have no expected type for an implicit `.name` to resolve against. | `composer_slots` golden; `composer_backend::a_composer_draws_the_apps_own_parts_in_its_slots`. **Not run on a device.** |
| The chrome over the content (owner, 2026-12-05: a transparent top toolbar with the content behind it, content behind the tab bar and the safe area, with a composer in `.bottomToolbar`) | Measured on an emulator with `tests/chrome-behind` (`scripts/chrome-behind-device.mjs`). A screen's bottom toolbar keeps its room under the content by default (`placement: "inset"`); `.bottomToolbar(view, { placement: "overlay", scrollEdge: "none" })` runs the rows behind the composer and the navigation bar's strip and leaves the last row clear of it. The top toolbar draws no bar of its own; Bloom's scroll edge (the default) puts the page's colour over the status bar and fades it across the toolbar's row, and `.scrollEdge(.none)` on the screen shows the rows through both. What was broken: a screen with a top toolbar was padded below the status bar by the stack's `Screen`, so rows stopped at its foot even with no scroll edge. `Screen` now leaves the status bar to a `ScreenChrome` that has a top toolbar, which keeps the first row clear of it (`ChromeInsets.status`) and places the toolbar below it; a screen within one that already does leaves it alone. The scroll edge is an app's choice per screen: the runtime does not change what `.scrollEdge` asks. | `chrome-behind-device.mjs` (10 checks on the stack's root, a pushed screen and a screen with the scroll edge kept). |
| The folded composer pill did not draw its add button or the mode control (Gemies 69) | The folded `Composer(layout: "pill", expandOnFocus: true)` draws `leading` (else the accessory button) and `compactModeControl` at the start of the field's line; focus fades them out and the card's toolbar row takes `leading` and `modeControl`. `ComposerFocusLayout(editor, accessory, action, collapsed?)` takes the folded pill's start as an optional fourth view (the language's spec says `view?`). Kotlin draws it and animates it; the DOM draws it (inline styles, no stylesheet change: `styles.generated.ts` needs Bun with `react-native` installed to regenerate); the Swift layout reserves and fades it. **Not compiled: the Swift and the DOM TypeScript (no `node_modules` here).** | `composer_slots` golden; `composer_backend::a_composer_draws_the_apps_own_parts_in_its_slots`; an emulator capture of the folded and the focused pill. |
| The chat headers' title block (Gemies 68: `titleVisual`, `titleAppearance: capsule`, `titleLayout: stacked`, `titleAlign: center`) | `TopToolbar("Name").titleAlign(.center).titleLayout(.stacked).titleAppearance(.capsule).titleVisual { … }`: the visual above the label, which sits in a glass capsule 24 round, rising over the visual's foot by an eighth of its height (12 dp at most); a visual with an inline layout sits beside the label; a stacked identity hangs from the row's top and is not held to its height. A view in `.titleVisual` is written as a trailing closure (an implicit `.name` in a modifier's argument has no expected type). The spec (`language.json`, `spec.generated.rs`, `token_params.generated.rs`), the typed `TopToolbarView` and the React host are updated by hand: **`bun run generate` in `packages/bloom-language` has to refresh `spec.generated.ts` and the reference pages, and the DOM `TopToolbar` does not draw the three yet (no `node_modules` here).** | `top_toolbar_identity` golden; `kotlin_top_toolbar_identity`; an emulator capture. |
| The AI chat's own turns on Kotlin (`AiChatUserMessage`, `AiChatAssistantMessage`, `AiChatMessageLine`) | `AiChatUserMessage(AiChatMessageLine("…"), { animate:, actions: view })`: what the person wrote on the surface one step above the page (`surfaceFillOn` of `backgroundSecondary`, a 1 dp card shadow), 16 dp round, 12 by 11 inside, pushed to the end with a 6 dp bleed and half the column plus the bleed at most; not the messenger's primary-colour `MessageBubble`. `AiChatAssistantMessage(view, { animate:, feedback: view })`: the reply's blocks, full width, 8 dp apart, no surface. `AiChatMessageLine("…" \| view).tint(.secondary).selectable(false)`: a paragraph in `body-regular` (selectable by default), a status line in the muted tone, or a block. `animate` plays the web's reveal (the turn fades in over 400 ms, its lines rise 6 dp over 500 ms, 180 ms apart); the system's animations off settle it. The like, dislike and copy row of the React default is the app's to draw (`feedback:` takes a view; `feedback: true` is reported). A reply's blocks that are not `AiChatMessageLine`s are shown at once, not staggered. Several lines are written in a stack (`AiChatAssistantMessage(VStack { … })`): a trailing closure counts each statement as an argument. | `ai_chat_messages` golden; `ai-chat-turns` harness case (a capture of the design as reference); an emulator capture. |
| The ambient field of the welcome and the chat (owner, 2026-12-05) | `AmbientField({ entrance:, paused:, intensity:, layout: "screen" \| "sheet", state: "idle" \| … })` (`.paused(busy)`): `AmbientField.tsx`'s three blobs (violet, olive, orange) entering and drifting over a warm floor glow, blended with the page (`multiply` light, `screen` dark). Drawn on one canvas with the animation read in the draw phase: nothing recomposes per frame, no blur (a gradient that falls to nothing inside its circle is the soft edge the web gets from a 70 px blur, which would blur the page every frame), the drift redrawn at 30 Hz from one clock and still when the system's animations are off or the field is paused. Measured on an emulator with `dumpsys gfxinfo` (a software renderer, an upper bound): 31 frames a second, 50th percentile 17 ms, 90th 19 ms, against 0 frames with no field on the same static screen; at 60 Hz it was 63 frames a second, 23 ms and 36 ms. Kotlin only: **the DOM draws nothing for it yet, and the spec's `AmbientField` is hand-written (`language.json`, `spec.generated.rs`; no TypeScript constructor or `entries` yet).** | `ambient_field` golden; `scripts/ambient-field-device.mjs` (coloured foot, drifts, still with animations off, at most about 30 frames a second). |
| Alia's light and rim (`.aliaLight()`; Gemies 60, `AliaLightCanvas.kt`, `AliaRimHost.kt`) | A universal modifier of the language: `.aliaLight(corner?, paused?)`, the spectrum of the "Ask Alia" button, one broad band of colour (violet, rose, amber, green, teal, blue) travelling the view's outline in 4.4 s (0.68 to 1.32 times its mean speed) and diffusing into the face and the air past the edge. Gemies' own tables (`alia-spectrum-geometry.ts`) in Kotlin and in the DOM, held equal by a cargo test. **Kotlin** (`AliaLight.kt`): one AGSL shader (the rim's signed-distance field, any corner radius) with a sweep gradient and a falloff gradient as children; five uniforms a frame, nothing recomposed, redrawn at 30 Hz in the draw phase over the ring that holds the light (not the face), rests at the web's resting frame when `ValueAnimator.areAnimatorsEnabled()` is false and asks for no frame; `paused` keeps its place. The falloff is measured in the height of a control, at most 44 dp, so a composer card has a button's halo. **DOM** (`alia-light.ts`): Gemies' web way: a conic gradient on a turning square (one Web Animations track, no script per frame) seen through an SVG mask of the outline's distance; `prefers-reduced-motion`, `paused` and the viewport stop it; a view that clips before it is lit (`.corner(.xl).aliaLight(.xl)`) gets its clip moved out by the light's reach (`overflow: clip` with `overflow-clip-margin`). Measured on an emulator with `dumpsys gfxinfo` (a software renderer, an upper bound): 29 frames a second, 50th percentile 17 ms, 90th 19 ms, against 0 frames with the animations off or the light paused (at the display's rate, 60 Hz, the same screen took 44 frames a second and a 42 ms median: the shader costs about 14 ms a frame there). **Not done: the voice variant of the light (`AliaVoicePaint`, the aqua crest) and the launcher's caption and handoff (`AliaLauncherHost.kt`); below Android 13 (API 33, no AGSL) the light is not drawn and the view is as it was; the React host and SwiftUI draw nothing for it (SwiftUI reports it, B0960); the DOM's `ChatComposer` is not drawn, so the composer's light on the web is on `Composer`.** | `alia_light` golden, `alia_light.rs` (tables equal on both backends, the Kotlin contract, SwiftUI's report), `dom.rs` (`m$aliaLight` with its corner and pause), `dom/__tests__/alia-light.test.ts` (jsdom: geometry, mask, rest, pause, reduced motion, viewport, clip), `crates/bloomc/scripts/alia-light-chrome.mjs` (headless Chrome through playwright-core: a halo on the lit pill and none on its twin, it travels, reduced motion keeps it still), `scripts/alia-light-device.mjs` (emulator: halo on the lit pill and none on its twin, it travels, a paused light and "Remove animations" keep it still, 30 frames a second), the `alia-light` case of the parity harness; Chrome headless of the DOM build |
| The app's own fonts and images (owner: the web's display face and Inter; the mascots as `data:` URIs because Bloom packed no images) | `App(fonts: ["Resources/Fonts/InterVariable.ttf", "Resources/Fonts/BlomusModernus-Regular.ttf", "Resources/Fonts/BlomusModernus-Bold.ttf"], resources: ["Resources/Images/pepe.png"])`: the files are copied into the Android project's assets (`fonts/`, `resources/`), the runtime already read Bloom's faces there by name (`InterVariable.ttf` is now accepted beside `Inter.ttf`), and `Image("pepe")` draws a packed image by its name without the extension, before the app's image resolver. Only an extension each kind can be (`.ttf`/`.otf`; `.png`/`.jpg`/`.jpeg`/`.webp`) and a file that exists are accepted, else a diagnostic or a build error by path. **The web: the DOM build packs the fonts too** (`bloom build web --renderer dom`: each of the app's `.ttf`/`.otf` faces is copied to `fonts/<file name>` and declared as `@font-face` under the family the page's text roles already name, `Inter` (all weights) and `BlomusModernus` 400 and 700, the display face only where the page's stylesheet names it, before Bloom's own `.woff2` of an install is looked for); a file that is not one of Bloom's faces is not declared (the runtime has no way to ask for another family). **The images are Android's: the web has no `Image` node (B0960, another branch is drawing it) so there is nothing to resolve a packed name on the DOM, and the DOM build does not copy the images.** | `native_app_files` (two tests); `scripts/app-files-device.mjs` (the fonts and image are in the APK, the headline's width changes with the face, the image is drawn); web: `dom.rs::a_page_declares_the_fonts_the_app_packs`, `standalone_web::the_dom_build_declares_the_fonts_the_app_packs`, `crates/bloomc/scripts/web-fonts-chrome.mjs` (headless Chrome: the headline is 203 px wide in the browser's own serif and 173 px in the packed display face). |

## Open

### The composer and the launcher into Alia's conversation sheet (`alia-sheet-transition.ts`), the morph with the light

What the design does (`ask-alia-apertura-android.mp4`, Gemies' `AliaConversationSheet.tsx`, `AliaMorphLight.android.tsx`,
`AliaLauncherHost.kt`): the lit "Ask Alia" pill grows into the sheet that holds the conversation (the glass is one surface
that changes its rectangle from the pill's to the sheet's, with the outline's corners going from a pill's to the sheet's),
and goes back to the pill when the sheet is dismissed; the light does not vanish with the pill, it follows the outline of
the growing surface (`AliaRimPaint` is given the interpolated rectangle and its four radii each frame, and the spectrum
keeps its orbit, `spectrumFrame`, across the hand-off) and fades into the sheet's own edge.

What Bloom has: the language already says the morph: `Button(...).glassID("ask", scope)` for the source and
`BottomSheet { … }.glassID("ask", scope).glassTransition(.matchedGeometry)` for the sheet
(`AliaSheetPresentation.bloom`), which Kotlin writes as `BloomGlassSource` and `BloomSheet(sourceID:, namespace:,
transition: GlassTransition.matchedGeometry)` over the lens engine's `GlassMatchedSheetView` (`GlassPresentation.kt`); and
what this branch adds: `.aliaLight(corner, paused)`, which is the light's rim for any rectangle and any corner radius, with
the orbit kept in one clock (`elapsed`). **So the two halves exist; what is missing is the join: the matched surface is
painted by the lens engine in a layer above the dialog, from the two real views, and nothing hands it the light.** The
join needs the engine's per-frame rectangle and radii (the `GlassMatchedSheetView` coordinator already has them:
`onProgress`) to reach a light drawn in that layer, and the source's light to stop while its view is hidden under the
overlay and start again from the orbit's place when it returns. That is a change inside the lens engine's overlay
(`so.oxy.bloom.glassmenu.presentation`, owned by the `sheet-optical-scope` work), not in the modifier: `bloomAliaLight`
takes its rectangle from the view it is on and has no way to draw in another layer.

Not verified, and a smallest reproduction for whoever does it: `Button("Ask Alia").style(.glass).glassID("ask", scope)
.aliaLight().onPress { presented = true }.sheet(presented) { BottomSheet { Text("Alia") }.glassID("ask",
scope).glassTransition(.matchedGeometry) }` in a `@Namespace` view, on an API 35 emulator with the animations on. The lit
pill is drawn (`tests/alia-light` shows it); a tap on it (`input tap` at its centre, a node of the accessibility tree that
is `clickable`) did **not** present the sheet in my run: not with the morph, not with the `.glassID` and
`.glassTransition` taken off, and not with the `.sheet` taken off altogether and the button's label bound to the state its
press sets (`Button(presented ? "Opened" : "Ask Alia")`, glass or solid, after `input tap` and after a 400 ms
`input swipe` on it), which never changed. So in that app the press did not reach the handler, and it is not the sheet
or the glass. A tap on the composer of `tests/alia-light` (`input tap` at the foot of the screen) did expand it, so the
harness's input works; what differs is a button at the top edge of an app with a `Spacer` row, which I could not
explain in the time I had. The morph itself was never seen. Nothing here is a claim about the morph.

### Standard library modules the Android build still does not link

Checked by compiling a module that names each: `Splash.preventAutoHide()` and
`DocumentPicker.pick([.pdf])` (`Splash.bloom`, `Documents.bloom`) fail with `Unresolved reference
'Splash__preventAutoHide'` and `'DocumentPicker__pick'`: they have no Android Kotlin in `STD_RUNTIME`
(the React Native build answers them with TurboModules). `Image` and `Video` were not exercised.
Everything else a program is likely to use (`Task`, `TaskGroup`, `AsyncStream`, `sleep`, `Math`,
`Regex`, `Logger`, `Date`, `Pasteboard`, `Storage`, `URL`, `JSON`, `HTTP`) compiles.

### What Oxy has to change on its side for G3 (oxy is not edited here)

* `packages/core/bloom-android` (`OxyHost`: `OxyNativeHost`, `OxyHostAccount`, the `extern native`
  `OxyPlatform`) has no `Package.bloom`, so there is nothing to put in `.package("OxyHost", path:)`.
  It needs one (`.module("OxyHost", dependencies: ["OxyCore", "OxyDeviceSession"])` and a
  `.native("OxyPlatform", kotlin: …)` target beside it). Putting that `.native` target in
  `packages/core/bloom` instead hits G2 (below): `bloomc build --lib` of core compiles the target's
  `.bloom` and fails with `cannot find the module ./NativePlatformBridge`.
* `OxyAccountUI` can then drop its copy of the sign-in types (`SignInService.bloom`) and write
  `.package("OxyCore", path: "../../core/bloom")` + `import OxyCore`, which removes the `B0807` an app
  that reads both copies gets (`AccountOption is declared in more than one place`). Not run here:
  oxy was not edited.
* An app imports the modules by naming the package once: `.package("OxyCore", path: …)` and
  `dependencies: ["OxyCore"]` on the target, then `import OxyCore`, `import OxyDeviceSession` (any
  `.module` of that package).

### G2: a `.native` target stops the TypeScript library build

Reproduction in `docs/auth/bloom-native-gaps.md` of oxy (`bloomc build . --lib --emit ts` of a package
with `.native("Platform", kotlin: …)`): `cannot find the module ./NativePlatformBridge (a platform's alternative
needs --platform)`. Not started: the library build compiles every `.bloom` under the package's directory,
and a `.native` target's are declarations of Kotlin/Swift functions with no TypeScript.

### The rest of Oxy G4

* The Swift side: the `.native` target's `swift:` directory is not copied into the generated Swift
  package (`Sources/<Module>`), so an `extern native` call has nothing on iOS either.
* A native Kotlin module that needs a Gradle library (the hybrid build reads them with
  `native_dependencies`) has none in the standalone project.

### The DOM build (Gemies 5 to 11): what is still open

Gemies 5 to 9 are closed (see the table). Still open, each reproducing on `bloom build web --renderer dom` of a
package with a view that has:

1. `.title("…")`, `.toolbarLeading { … }` on a page: `.title` only warns (`Bloom DOM: .title() does nothing on
   this node`) and `.toolbarLeading` is `B0960`; a page's chrome is `TopToolbar` on the DOM, which the screen
   modifiers do not feed yet (the Kotlin backend draws them through `ScreenChrome`).
2. `.colorPreset(prefs.colorPreset).colorScope(prefs.colorScope)`: `.colorScope` is `B0960`, and the page draws
   with the default theme. The DOM runtime's styles are generated for one palette (`styles.generated.ts`); a preset
   needs the theme engine's palette written as CSS variables on the scope's element.
3. `NavigationStack`, `Tabs`, `Avatar`, `EmptyState` (and `Skeleton`, `Badge`, `Chip`) are `B0960` one by one:
   the DOM runtime has none of them (Kotlin draws them all since this branch), so Activity, Gemies and Alia have
   no web from one `.bloom`. `NavigationStack` and `Tabs` need a history-backed stack and a tab host.
4. A view that binds an `@Observable` in its body, or reads `@Environment(\.openURL)` in an `App`: `B0961`.
5. `.frame(maxWidth: "640")` draws a column of about 372 px (undiagnosed).

### Where the DOM and the platform modules stand (updated: the DOM's `NavigationStack` and screen chrome are drawn, below) (nothing of this is started in code)

The facts the next change starts from, found while doing the rest:

* **The DOM's theme is `light-dark()` variables on `:root` for one palette** (`styles.generated.ts`, from
  `scripts/dom/generate.ts`). `.colorScope(.light | .dark)` is therefore a `color-scheme` on the scope's element
  (`[data-theme]` already selects it); `.colorPreset` and `.seed` need each preset's palette as a block of the same
  variables (about 25 KB with the aliases, written as `var()` references instead of copies it would be a few KB),
  which the generator has to write for the spec's presets and the stylesheet pruning (`prune_stylesheet`) has to
  keep only for the presets a page names.
* **The DOM runtime has no navigator**: `navigation.ts` is `navigate(href)` through `history`/an app's router.
  `NavigationStack` and `Tabs` need a stack of typed routes in a signal, the environment navigator
  (`push`, `dismiss`, `.onBack`) the Kotlin runtime has, the browser's back button (`popstate`) and a tab host; `.title`
  and `.toolbarLeading` then feed the `TopToolbar` the DOM already draws (`top-toolbar.ts`) from the stack's top screen.
* **A DOM node is** a function in `nodes.ts`, rules in `nodes.css`, its name in `emit/dom.rs`'s `NODES` and its
  modifiers in `MODIFIERS` (the test `every_node_and_modifier_the_emitter_lowers_is_the_runtimes` holds the three
  together). `EmptyState`, `Skeleton`, `Badge`, `Chip`, `Avatar` follow `Admonition`'s pattern; their Kotlin
  semantics are `ui/Display.kt`'s.
* **Platform modules**: `Splash` and `DocumentPicker` have TurboModules only (`Native/BloomSplash`, `Native/BloomDocuments`);
  Android needs their Kotlin in `STD_RUNTIME` (`Splash`: the activity's splash screen API; `DocumentPicker`: an
  `ActivityResultContract` the generated activity registers). The stdlib has no WebSocket, camera or photo picker, no
  runtime permissions and no push: each is a new `extern native` module (Kotlin `WebSocket` over OkHttp or
  `HttpURLConnection` upgrade, `ActivityResultContracts.TakePicture`/`PickVisualMedia`, `ActivityResultContracts.RequestPermission`,
  `FirebaseMessagingService` through a manifest `<service>` that `App(…)` would declare) with the `Task`/closure style
  of `HTTPClient.stream` (closures, since the language has no `for await`).

### Gemies' gaps 63 to 67 (2026-12-05)

Reported by the Gemies native app (`docs/native-migration.md` there), closed one by one:

* **63, `Checkbox`**: a node of the runtime (`ui/Checkbox.kt`): the box (12, 14, 16 or 20 by `.size`, 4 radius), its label and
  `.description` beside it in the rung's type, the tone's colour and tick when on, the bar of `.indeterminate()`, the dim of a
  disabled box (not its label) and `.readOnly()`. It is one accessibility node: checkable, named by its label, toggled by a tap
  anywhere on the row. Not drawn: the 200 ms draw-in of the tick, the hover and the focus ring (no pointer on the host), and the
  ramp's 600 is the tone darkened by 12% (the runtime has no ramp of a tone).
* **64, `.underlay(view)`**: the screen's layer behind everything, its toolbars included (`ScreenChrome(underlay = …)`), where it
  was `Unresolved reference 'bloomUnderlay'`. It sits below the layer the toolbars fade out, so the progressive edge reveals it
  (as `.screenBackground` is), and it is in no accessibility tree. Not done: the toolbars' glass does not refract it (its sample
  is the content layer over the page colour; React Native's screen samples the underlay).
* **71, `.tabBarStyle(.bare)` on a `NavigationStack(tabs:)`**: the tab bar the stack draws takes the spec's `bottomBarStyle`: `glass`
  (the capsule with the tabs' labels, the default) or `bare` (Codex's bar: no capsule and no labels, the tab in front on a plate in
  the accent, its glyph in the accent, the tab's name floating above the bar while a finger is down on it and dragged across).
  The pages' bottom inset follows the bar's own height. The measures were `bare*` in `Chrome.kt` already; what changed is that the
  active glyph is the accent (all three Codex captures) and not black or white. `.minimize`, `.hide` and `.progress` belong to the
  standalone `BottomBar` node, not to the stack's bar; the stack's bar does not minimise on scroll. No harness case against the
  captures: they are crops of a bar over a composer, not whole screens; `scripts/tab-bar-device.mjs` checks the three tabs, no labels,
  a tap, the floating name and the choice on release on an emulator.
* **65, `ContextMenu(view, Item(…), …)`**: a node of the runtime. A long press on the view (held without moving for the platform's
  long-press time, and watched before the view's own handlers, so a view that is pressed too keeps its tap) opens the rows as the
  engine's glass menu growing out of the press where the device draws it (API 33, animators on), else as the anchored panel under
  the view; the rest of that press is the menu's (no click reaches the view). The view keeps its place in its stack. Not done:
  `.actions(…)` and `.presentedAt(…)` of the node, and the `.contextMenu(…)` modifier of `ListItem` and `MailRow` (still reported
  as unsupported: a row's own press and a long press would have to be one gesture of the row, which is a change of `ListItem`'s own
  gesture, not of the menu); a bubble takes the node (`ContextMenu(Bubble(…), rows)`).
* **66, `.reply` and `.replyLine`**: `.reply` is Bloom's own speech-bubble outline (`ReplyIcon`), the same on the web; the arrow the web
  SDK draws for "Reply" is Remix `reply-line`, which Bloom's set lacked. It is in the set now (`RiReplyLine`, with its Kotlin
  and Swift glyphs, the DOM table and the SF symbol `arrowshape.turn.up.left`), written `.replyLine`.
* **66, `.fileCopy` and `.checkboxBlankCircle`**: both glyphs were in Bloom's set (Remix `file-copy-line`,
  `checkbox-blank-circle-line`) but not in the Android runtime's (`scripts/glyphs/*.txt`, `Icons.kt`), so the generated Kotlin said
  `Unresolved reference`. Added; `icons_fresh` holds them.

* **70, a `Menu` in a composer's `leading` slot stopped the app on opening the screen** (`IllegalArgumentException: layouts are not
  part of the same hierarchy`). The trigger of a glass `Menu` is Compose hosted in a view the engine anchors to, so it is a
  composition of its own; its glass (`bloomMaterial`) asked the screen's layer for where the screen sits relative to it with
  `LayoutCoordinates.transformFrom`, which needs one hierarchy. It is now asked in window coordinates when the two are not in one
  hierarchy (`ScreenLensPlacement.sample`), and as before when they are. Held by `scripts/menu-device.mjs` on `tests/menu-composer`
  (a composer in a floating bottom toolbar that follows the keyboard, a top toolbar and a row, each with a menu). The expanded pill
  does not draw its `trailing` slot (observed, not fixed here: the composer is the chat nodes' branch).

### The camera's black strip (2026-12-05)

The generated activity was already edge to edge over the display cutout (`enableEdgeToEdge()` sets `layoutInDisplayCutoutMode`
to `always` from API 30 and `shortEdges` on 28 and 29: the emulator's window reported `always`). What left a strip was the
screen: the navigation stack's `Screen` keeps the status bar's and the cutout's room clear around the content (so the toolbars and
the first row start below them), and a screen's `.underlay(…)` (the ambient field) was drawn inside that padding, so the strip
showed the page colour under it (near black in the dark Gemies preset). `ScreenChrome` now hands its underlay up to the
stack's `Screen` (`LocalScreenUnderlay`), which draws it across the whole window under the padding; outside a stack the chrome draws
it in a box of the whole window around its own padded body. Checked on an emulator with the tall cutout overlay
(`cmd overlay enable --user 0 com.android.internal.display.cutout.emulation.tall`), online (`captive_portal_mode 0`, or the
offline banner covers the band): a pixel row of a screenshot under the status bar and the cutout is the underlay's colour, in an app
with no stack (`host-nodes-device.mjs`) and in a stack's page (`tab-bar-device.mjs`).

### The content clipped at the status bar and the cutout (2026-12-05)

The Pixel showed the chat's rows cut dead at the cutout's inset (172 px) with nothing behind the status bar, although the page
colour had reached under it. The thread declares its top toolbar (`.topToolbarPlacement(.overlay)`, `.scrollEdge(.none)`,
`.topToolbar(…)`) and the screen puts the composer around it with `.bottomToolbar(…)`: two nested `ScreenChrome`s. The inner one
declared "draw behind the status bar" (`LocalScreenEdge`, which lifts the stack's `Screen` padding), but the outer one, with no top
toolbar of its own, padded the status bar's and the cutout's room itself (`windowInsetsPadding(safeTop)`), so the inner content
lived inside that padding and was clipped by it. The outer chrome now leaves the inset to a screen within it that draws behind
(`withinDrawsBehind`, read from the same `edge` state, so it follows when the inner chrome leaves). The test that missed it had
both toolbars on one view: `tests/chrome-behind` has a `nested` route (the top toolbar on a view within the one that holds the
composer) and `chrome-behind-device.mjs` checks, with the tall cutout overlay, that rows show in the cutout's whole strip
(`DisplayCutout{insets=…}` from `dumpsys window`), on the stack's root, a pushed screen and the nested one. Without the
change, `nested` fails both the status-bar and the cutout checks; with it all 17 pass. Gemies' own chat (the same shape) was built
and seen on the emulator before and after: before, the first bubble is cut at y=132 (the inset); after, bubbles scroll to the
window's top edge. The first row at rest still starts below the toolbar (the scroll's content padding is unchanged).

### The folded pill's height (2026-12-05)

The pill was as high as its controls plus 4 dp (44 dp on the emulator, 40 on the Pixel's v50) and the controls sat 4 dp from its edge;
Bloom's own pill (`ComposerPillBase.tsx`, the model the app took: `compactInputHeight` 52, `CONTROL_SIZE` 36, `PILL_INSET` =
(52 - 36) / 2 = 8) is 52 dp with 36 dp controls 8 dp from every edge, concentric with its corner. `ComposerBar.bloom` now says it
(`pillInset`) and the three pill layouts of `PortableComposer.bloom` pad by it and are at least `compactInputHeight` high; the
Kotlin, Swift and DOM are regenerated from it. The numbers come from the React Native constants, not from the screenshots of the
web or of ChatGPT (52 dp as well, with 40 to 44 dp discs on the web: that is the web's own sizing, not what the shared source
holds; one source for the three platforms stays 36). Measured on an emulator (`scripts/composer-pill-device.mjs`, `tests/composer-pill`:
the add button, the microphone and Codex's voice button as `emptyAction`): the folded pill is 52.2 dp, the three controls 36.2 dp
circles, 8.0 dp from the top and the foot, 8.0 dp from the start and the end; expanded to one line it is 88 dp with its foot where it was.
The pill's two buttons were already drawn (`onMicrophone` and `emptyAction` take the voice button while the draft is empty, and send
takes its place when there is text: `composerAction`, shared with React Native); the animation between the folded and the expanded pill is
`ComposerFocusLayout`'s one interpolation of the heights, and the frames between are not sampled by the test.

### The gap between the composer and the keyboard (2026-12-05)

`.bottomToolbar(view, { placement: "overlay", keyboard: "follow", keyboardGap: 8 })`: a bar that follows the keyboard keeps
`keyboardGap` points (8 by default) between itself and the keyboard, as Apple's and ChatGPT's composers do; the native hosts
draw it, and the room the bar takes (so the scroll's end) includes it. Not on the web or React Native: their `follow` is
the platform's own (the TypeScript option documents it). Checked on an emulator with the keyboard up (`menu-device.mjs`): 12 dp
from the add button to the keyboard (the pill's 4 and the gap's 8; without the gap, 4).

### The page's colour in the dark scheme (2026-12-05)

In the dark `gemies` preset `background` is `#001200` (near black) and `card` `#203b19`; React Native paints its screens `#203b19`
and the designs' captures show `#20381b` to `#253e1f`, while the Kotlin stack painted `background`. Bloom's own rule is the
reason: the first surface over the page is `card` in light and *a step off the page* in dark (`levelBackground`,
`src/styles/surface-levels.ts`), and the screens of React Native sit on that surface. `Colors.page` (what the stack's screens and the
lenses over them read) is now, when the host hands no `page` colour of its own, `card` in dark and `background` in light (light
coincides: `#d5f8c6` in both). `scripts/page-color-device.mjs` checks on an emulator that an empty region of a dark stack screen
is `#203b19`. A sheet or a menu keeps `background`.

### A sheet as a panel to the edges (2026-12-05)

The owner's camera sheet is a panel across the whole width and to the window's edges, only its top corners round, no handle,
buttons round. A `BottomSheet` says it with `.dragIndicator(.hidden)` (it existed), `.edgeToEdge()` (no padding in the body, no
width limit), `.presentationCornerRadius(40)` (the top corners, in points) and `.presentationBackground(.card)` (its own fill in
place of its material), three new modifiers of the spec's bottomSheet; the Kotlin `BloomSheet` takes them (`edgeToEdge`,
`cornerRadius`, `background`). The web and React Native sheets and SwiftUI (which has `presentationBackground` and
`presentationCornerRadius` of its own) do not read them yet. A `Button(Icon(.add)).style(.subtle).corner(.full)` is a circle on
Kotlin already (checked: as wide as it is high). Checked on an emulator (`host-nodes-device.mjs`): the sheet reaches both edges, its top corners
are round, there is no handle and it is one fill.

### Not asked for here

`ColorPreset` cannot be made from a string, so an app that stores the person's accent as a name maps it
with a `switch` to the case; Oxy G8 to G10 (JSON `null` against absent, the conformance harness, the HTTP
intercept's headers) are untouched.
