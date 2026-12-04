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
| Oxy G5: two `?.` bindings in one `guard` break the TypeScript | The in-place clause closed one parenthesis too many (and the await form one too many). | `guard_optional_chain.rs` (fails without the fix) |
| Oxy G6: a struct with no fields and an explicit `init() {}` | `self` is the `data object`. | `kotlin_empty_struct_init.rs`; Gradle compile |
| Oxy G7: `error as? HTTPError` never matches on Kotlin | `as?` goes through the type's `cast`, as `catch let e as HTTPError` does. | `kotlin_error_cast.rs`; Gradle compile |

"Gradle compile" is `gradle :app:compileDebugKotlin` of the generated project of a package that uses
the feature (Gradle 9.4.1, JDK 17, SDK 37, offline).

## Open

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

### Not asked for here

`ColorPreset` cannot be made from a string, so an app that stores the person's accent as a name maps it
with a `switch` to the case; Oxy G8 to G10 (JSON `null` against absent, the conformance harness, the HTTP
intercept's headers) are untouched.
