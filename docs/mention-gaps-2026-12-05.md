# What Mention's migration found in Bloom (2026-12-05)

The gaps `docs/bloom-gaps/` of Mention's `claude/bloom-migration-next` lists (G1 to G14, pinned toolchain
Bloom 24.4.0, language 2.14.0, compiler 1.22.0), re-run against this line (`claude/toolbar-rename`
plus `claude/mention-gaps`). A closed gap names its commit and its test; an open one says why it is open
and the shape of the fix.

## Closed or already closed

| Gap | State | Tested by |
| --- | --- | --- |
| G4 `if let x = <TS ternary>` is `if (true)` | Already closed by #1593 (`if let` of a TS value tests it for `null`): the exact repro emits `(value != null) ? …`. No change to the compiler; the regression test now holds Mention's shape and the inline ternary. | `crates/lang/tests/foreign_collection_property.rs::an_if_let_of_a_ts_ternary_tests_it_for_null` |
| G6 `.count` of a `Foreign` is `.count` | Closed: `.count`, `.isEmpty`, `.first` and `.last` of a TS value Bloom could not type are B0601 with the fix (annotate, or `items["count"]` for a TS field of that name). `bloomc migrate` still respells its draft's `.count` to `.length` there. | `foreign_collection_property.rs` (5 tests), the `migrate` goldens (`package/json-member-kind`) |
| G7 a `body` that is only a `for` is B0504 | Not a fragment form; the error now names the loop and the fix (`Group { for … }`) instead of "this body draws nothing". | `crates/lang/tests/body_only_for.rs` |
| G2 (half) no `region` role | `.role(.region)` (`'region'`), written as React Native's `role="region"`, the DOM's, SwiftUI's `accessibilityElement(children: .contain)`; Compose has no role for it. | `parity/layout.cases.tsx` (`role region`, native and web) |
| G11 the Kotlin backend lacks seven nodes | `Skeleton`, `SkeletonGroup`, `EmptyState`, `Chip` were already drawn by this line (and `Badge`); `StatBar`, `SplitBar`, `Sparkline` and `CappedChipRow` are new on Kotlin and on the DOM. `ProfileScreen` and `ConnectionsScreen`: 16 uncovered constructs on `main` became 0 (see below). | `tests/golden/meter_nodes.kt` (compiled with kotlinc), `tests/android/MetersTest.kt` (7 device tests), `src/dom/__tests__/meters.test.ts` (13), `dom.rs::the_meter_nodes_are_drawn` |
| G12 `migrate` keeps `queryClient` calls | A `queryClient` call the codemod has no form for, in a file whose `useQuery` it makes `@Query`, carries a `// bloom: review` note (the file is "needs review"). `invalidateQueries({ queryKey })` was already `QueryCache.shared.invalidate(k)` on this line. `Platform.OS` as `#if os(…)` is exact (a platform constant per build, as Metro's per-platform bundle), so it has no marker. Tokens the pinned language lacks (`.header`, `Header`, `.footer`, `.headerPlacement`) are the toolbar rename, not a migrate bug: Mention moves to `TopToolbar`, `.topToolbar`, `.bottomToolbar`, `.topToolbarPlacement` with this line. | `crates/migrate/tests/fixtures/package/stale-query-client.*` |
| G13 `HTTPClient` has fixed headers | `HTTPClient(…).authorizing { request in … }` (the `Authorization` value, asked on every request; `none` leaves the client's headers) and `.whenUnauthorized { … }` (`async -> Bool`: refresh, then one retry with the authorizer asked again; a second 401, or `false`, is the `HTTPError`). The refresh is single-flight per client: N concurrent 401s run it once and share its answer, a late 401 after a refresh that succeeded does not start another. `send` and `stream` retry (a 401 has streamed nothing), `upload` only authorizes. One Bloom implementation in the stdlib, so Kotlin and the DOM are the same code; the flight is `singleFlight` (a shared promise on the DOM, a `CompletableDeferred` under a lock on Kotlin). Not a `HTTPClient(authorizer:)` initializer: an `init` in an extension imports unused symbols into every caller. | `test/stdlib-http-authorizer.test.ts` (14: concurrency, shared `false`, second 401, late 401), `HttpStreamConformance.kt` with a local JVM server (`PROGRAM=http-stream bash crates/native/scripts/jvm-programs.sh`) |

### G11 on Mention's own sources

`bloom-native emit --target kotlin-compose . --module MentionNative` on a copy of Mention's
`packages/frontend` with `g11-native-profile-and-connections.patch` applied: with this branch's binary, 0
constructs not covered and 77 files emitted. Two source changes in the copy, neither a Bloom gap:

- The toolbar vocabulary of this line: `.footer { … }` is `.bottomToolbar { … }`, `.headerPlacement` is
  `.topToolbarPlacement`, `.header(Header(…))` is `.topToolbar(TopToolbar(…))`.
- The native sheet's own form: `.sheet(holding, { BottomSheet { ProfileLinkActions(…) } }, { onDismiss: … })`
  (a native sheet's content is a `BottomSheet`; the source had the view alone).

`compileDebugKotlin` over that output reports three errors, none in the new nodes: `Unresolved reference
'film'` (`ProfileMedia.kt:252`, a glyph this icon set lacks), and `mention.App` in `MainActivity.kt` twice
(the `Native/compose` overlay of Mention's own Gradle layer, not applied in the copy).

## Open

- **iOS `HTTPClient`** (`runtime/ios/Sources/Bloom/HTTP.swift`, hand-written) has no authorizer or single flight yet.
- **G1 hyphenated props** (`Text(role: "heading", "aria-level": 1)` is B0104). A call argument label that is
  a plain string literal, `"aria-level": 1`, for a TS component (a JSX prop), is a small parser change
  (`Parser::args` already lexes record keys that way) plus `bloom_fmt` (print a non-identifier label quoted) and
  the emitter, which already quotes non-identifier keys (`prop_key`). Not done: the grammar of
  `packages/tree-sitter-bloom` must change in the same PR and no `tree-sitter` CLI was available here to
  generate and test it. The workaround stands, `..["aria-level": 1]`.
- **G2 heading level.** `.headingLevel(n)` exists but is the `TopToolbar` title's (`aria-level` of the screen
  title); on a `Text` it does nothing. A level on any `.role(.header)` view is a modifier the four renderers read:
  React (`aria-level`, react-native-web only), DOM (`aria-level`), SwiftUI (`accessibilityHeading(.hN)`), Compose
  (no level: `heading()` only).
- **G3 `Button(href:, target:, textStyle:)`.** The node has `.link(url)`, which opens a new tab only on a
  middle or modified click on the web. A `target`-like option is a design: `.link(url, newTab: true)` across the
  four renderers, and `.font(…)`/`.weight(…)` cover `textStyle`. Not done.
- **G5 a TS value as a child draws nothing.** On this line the repro compiles to `children: state.value.title`
  of the React Native `Text`, and a Bloom `Text { value }` takes it as a run: both draw. What is left is a bare
  TS string as a child of a container (`VStack { value }`), which the runtime does not draw (a container's child is
  a view) and which is `satisfies Child` checked only where `tsc` knows the type; not statically decidable (a TS
  value may be a view), so no diagnostic.
- **G8, G9, G10.** Unchanged. G9: `Audio`, `Camera`, `Permissions`, `WebSocket`, `Media`, `Viewport` are in this
  line; notifications, SQLite, SecureStore, ShareIntent, Location, WebView, Lottie and LiveKit are not.

## G14 the lazy boundary (design, not implemented)

Mention's `MentionSettingsProvider` is a `lazy(() => import(...))` chunk behind `<Suspense>`, its pages
loading on the first open. This line already has the boundary: `import lazy { SettingsDialog } from
"./SettingsDialog"` (a `.bloom` view or a TS component), `Deferred { SettingsDialog() } placeholder: { … }`,
`Deferred(after: preloadTagField())` and `preload(SettingsDialog)` (spec, "Lazy views"; B0611 to B0614). On the
web it is one `lazyView(() => import(...))`, a chunk of its own, drawn in `Suspense`; on Kotlin one APK holds
every view, so the call is static, `Deferred` draws its content and `preload` does nothing. What
Mention still lacks, in order of cost:

1. **`migrate` of React's `lazy` + `Suspense`.** `module.rs` keeps `lazy(() => import(…))` as the interop
   form `lazy { import(…) }` and refuses a bare `import()` elsewhere. It should write `import lazy { X } from
   "./X"` for the module-level `const X = lazy(() => import('./X'))` pattern and `Deferred { … } placeholder: { … }`
   for the `<Suspense fallback>` around it, and refuse (with the reason) a `lazy` whose component is chosen at
   run time. Small; the language side exists.
2. **The DOM renderer draws a lazy view** (B0960 today). `lazyView` is a promise and a placeholder: the DOM
   runtime needs a `Deferred` node that holds the placeholder until each lazy child's `import()` settles and
   then replaces it, the same memoised, retried-on-failure load as the React runtime's. A chunk of its own is
   what `bloomc build web --renderer dom` already gives any dynamic `import()`.
3. **A bundle budget per deferred module.** Mention's `bundle-budgets.json` keeps a total, an initial and a
   per-file budget, and `deferredSources`, a hand-written list of regexes saying which source files must stay
   out of the initial bundle. The compiler knows exactly that set: the lazy views of every `import lazy`. The
   proposal is for `bloomc build web` to write a `bloom-chunks.json` beside the bundle (each lazy view, its
   chunk file, its bytes and gzip, and the initial chunks) and for `Package.bloom` to take a budget by name,
   `.target(…, budgets: ["SettingsDialog": .kilobytes(180), "initial": .kilobytes(350)])`; the build fails when a
   lazy view's chunk exceeds it, or when a lazy view's module is reachable from the initial chunk by a non-lazy
   import (the one mistake `deferredSources` exists to catch). Kotlin has no equivalent and needs none: one APK,
   and APK size is a store budget, not a chunk one.
