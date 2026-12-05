# ADR 0006: Hot reload and the inspector

- **Status:** accepted for the web (built: `bloom dev web`), partly built for Android (`bloom dev
  android`, a rebuild-and-reinstall loop) with the rest designed here (2026-12-05). Spanish summary:
  [0006-resumen-es.md](0006-resumen-es.md).
- **Builds on:** [ADR 0003](0003-native-backends.md) (which says iterating on Compose "needs
  Compose's hot reload or Live Edit, which `bloom run` would have to drive"),
  [ADR 0004](0004-leaving-react.md) (the web without React) and [ADR 0005](0005-atrium-bloom-app-host.md)
  (Atrium, whose live loop is A4).
- **Question:** what is Bloom's equivalent of React's edit loop (Fast Refresh and the devtools):
  save a `.bloom` file, see the app change at once with its state kept, see what is wrong on the
  page, and point at any node and find the line that drew it? And what can that be on Android?

## What there was (checked on `origin/main` 0b1db8456, 2026-12-05)

| Piece | What it did |
|---|---|
| `bloom run web` | Built the page with `bun build` (a bundle, minified unless `--dev`) and served `.bloom/dist/web/` as static files (`bun -e serve.js`). No watching: a save meant running it again, and a reload lost the page's state. |
| `bloom run android` | Emitted Kotlin, ran Gradle's `assembleDebug` (incremental, warm daemon), `adb install -r` and `am start`. One shot: no watching, and the app started at its root. |
| `bloom run atrium` | A1 of ADR 0005: compiles the package to a Bloom IR bundle, serves it behind a token with a long poll (`/poll?rev=N`) and a QR code, and recompiles on every save. |
| Atrium's loader | A2: `so.oxy.bloom.atrium` in Kotlin (manifest, SHA-256 of every module, ETags, the long poll), pure JVM, held by a conformance test against a local server. |
| Atrium's shell, the Bloom VM | **Not on `main`.** There is no app that scans the QR and no interpreter that runs IR (PR #1193, draft). The dev server serves a bundle nothing executes yet. |
| Compose hot reload | None. |

So, today, **Atrium reloads no UI**: it has the protocol (the half that downloads and verifies), not
the half that rebinds. That is ADR 0005's A3 and A4, and they wait on the VM.

## The web

`bloom dev web` serves the page unbundled and swaps the views a save changed in place. The
decisions, and why:

1. **No bundler in the loop.** Every module is its own ES module, compiled and held in memory by
   the dev server (`/@m/<path>?v=<session>.<rev>`), with the runtime's files and the tools beside
   them. A save costs the compile of the changed file (and of the files that import it, only when
   what they see of it changed: `bloom_lang::interface`, the same key the build cache uses), a
   strip of the types (`bloom_language_compiler::strip`, no new crate) and a push. `bun build` took
   seconds; this takes tens of milliseconds. The production build is untouched: it still bundles with
   `bun build`, and its output is byte for byte what it was (a test and a golden check say so).
2. **A module is replaced by importing it again under a new version.** The modules that import it
   are evaluated again too (they hold its old bindings): the server tells the page the changed set
   and its importers (`update`), each at its new `?v=`. The entry is never evaluated again (it
   mounts); a change to it, to `Package.bloom`, to a resource, a font or a string catalog sends
   `reload`, and the page comes back where it was (route, scroll, the text in its fields).
3. **A view is a stable function with a replaceable body (`$devView`).** Its importers hold the
   wrapper, so they need no change when the body does. Each call is an *instance* in a tree
   (parent, children, its element). A swap builds the new body of every live instance of a changed
   view, puts its element where the old one was, disposes the old one, and puts back the scroll and
   the focus (found by what each element is, `data-bloom-src`, not by its position). An instance
   whose body is not one element is rebuilt as part of the nearest view above it that is; when none
   is, the page reloads. This is the shape of React Fast Refresh, over signals instead of a
   virtual tree.
4. **`@State` is a keyed cell (`$devState`).** Found again by the path of the instance
   (`/App:0/Chat:0`, the lowest free index of that view name among its live siblings) and the
   state's name and type (`count:number`): the same state in the new body, or a fresh one when the
   type changed. A state outside any view is a plain signal.
5. **An error never blanks the page.** A save that does not compile changes nothing the page runs;
   the page shows the compiler's diagnostics (file, line, column, code, the frame) over itself, with
   a link that opens the file in the editor, until the next save compiles. The failed file is
   compiled again with the next save, whatever it is.
6. **Origins are compiled in, in development only.** `bloom_lang::Options::devtools` (set by
   `bloom dev web`, never by a build) makes the DOM emitter wrap each node call in
   `$devAt(node, "file:line:column", "View")`, each view in `$devView`, each `@State` in `$devState`. The
   tools are a module of the dev server (`@oxy.so/bloom-language/dom/dev`) that a production module never
   imports: there is nothing to tree-shake, because nothing refers to it. The inspector reads the
   `data-bloom-src` and `data-bloom-view` attributes and the instance tree.
7. **The state of a view is read from its cells, the environment from its context**, so nothing is
   held for the inspector in a production page.
8. **Honest limits.** A module's own state (an `@Observable` store a module creates) is created
   again when its module is evaluated again, as in Fast Refresh (an importer of a module that
   changed is evaluated again, so a store that imports a changed file is a new store); effects
   (`.task`, `.onAppear`) of a rebuilt view run again; a node a parent holds a reference to (a tab
   pane kept by the runtime) may hold the old element; the server listens on the loopback only.

## Android

The question is what `bloom run` can drive. In order of how much of the loop each keeps:

- **(a) Atrium** (ADR 0005). The right answer when the VM lands: the same IR rebinding as
  the web swap, no install, state kept. Today it reloads nothing (above), and it cannot run a project
  that uses `extern native`, bindings or a native outside Atrium's catalog, which Gemies and Mention do.
  It is the long-term loop for projects inside the catalog, and A4 (rebinding at safe points) is its
  acceptance. Nothing to build here before the VM.
- **(b) Compose Live Edit.** Android Studio's feature: the IDE compiles the changed function, its
  deploy agent redefines the class in the running process (ART's JVMTI `RedefineClasses`, which a
  debuggable app allows) and the Compose runtime invalidates the groups that function made
  (`HotReloader`, an internal API of `compose-runtime`). It is driven by the IDE; to my knowledge it has no
  command line, and JetBrains' Compose Hot Reload is for desktop JVM. `bloom run` cannot call it. Doing the
  same ourselves is possible and is a larger design (below).
- **(c) Rebuild, `adb install -r`, relaunch.** What there already is, made a loop. **Built**
  (`bloom dev android`): it watches the package, builds as `bloom run android` does (the Gradle
  daemon stays warm), installs over the running app and starts it again at the screens it was at.
  Where the app was is read from the device before it is replaced: a debug-only content provider
  (`app/src/debug/`, so no release build and no plain `bloom run android` holds it) writes the
  navigation's route stack to a file as it changes, and the new build opens those routes again by deep
  link, in order. What is not kept is the process: a screen's own state, a scroll, text in a field.
  Measured on a small app (two tabs and a pushed screen), an arm64 API 35 emulator, a warm Gradle daemon and
  a machine shared with other builds: the first build takes 20 s; each save after it takes 2.8 s median from
  the save to the app drawn again at the same screens (the Kotlin build 0.8 to 1.3 s, `adb install -r` and
  start 1.4 to 2.2 s; six saves, 2.8 to 3.9 s). A larger app's Gradle time is longer, which is what a hot swap
  would remove. A mistake prints the diagnostics and leaves the last good app on the device.

**A Compose hot swap of our own** (the design, not built): the debug build already is a debuggable
app. A `bloom dev android` that (1) compiles only the changed Kotlin with the same Kotlin and Compose
compiler the Gradle build uses (a warm compiler daemon), (2) dexes the changed classes (`d8`), (3) pushes
them and has a JVMTI agent in the app redefine them (`am attach-agent`; the agent is a small native
library built once and packaged in the debug source set, like the route recorder), and (4) asks the Compose
runtime to recompose the groups of the changed functions, keeps the state and the screen and replaces
a seconds-long Gradle build with a sub-second one. Its costs: a native agent per ABI to build and
maintain; ART's limits (a method body may change; a field, a method or a class may not, so those fall back
to (c)); the internal `HotReloader` API, which can change with Compose; and Bloom's emitted Kotlin must keep
every view a `@Composable` function whose state is `remember`ed under a stable key, which it does. It is
the right next step for Android if (c)'s time is the bottleneck, and it is a month of work, not a patch.
Decision: **build (c) now, design (b-by-ourselves) here, and let Atrium (a) arrive with the VM.**

## Cost to production

None, by construction and by test: `Options::devtools` is `None` in every build; a module compiled without it is
byte for byte what it was (`bloom build web` of two apps compared against `origin/main`'s binary: the same
files); the tools' modules are served only by the dev server; the Android recorder is in the debug source set.
`bloomc/tests/dev_web.rs` holds that a production bundle has none of `$dev…`, `data-bloom-src`, `/@dev/` or an
`EventSource`.

## Not decided here

- iOS (`bloom dev ios`): the SwiftUI backend's first build has not run on a Mac yet.
- A phone on the LAN for the web (`--lan`, as `bloom run atrium` has): the dev server is loopback-only for now.
- Source maps from the served JavaScript to the `.bloom` line: the origins on the nodes make the common case
  (what drew this?) work without them; a thrown error's stack still names the generated line.
