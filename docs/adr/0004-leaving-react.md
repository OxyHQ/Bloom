# ADR 0004: Leaving React

- **Status:** proposed (2026-11-30). The owner asked for it: "quiero dejar ya pronto React por
  completo, como hablamos". The open decisions are marked **D1–D6** and listed at the end.
  Spanish summary: [0004-resumen-es.md](0004-resumen-es.md).
- **Builds on:** [ADR 0001](0001-bloom-own-language.md) (the language),
  [ADR 0002](0002-swift-grade-language-and-toolchain.md) (the 2.0 surface, the toolchain, leaving
  Expo) and [ADR 0003](0003-native-backends.md) (full native: Kotlin + Compose, Swift + SwiftUI).
- **Prototypes:** PR #1153 (`feat/bloom-noreact-prototypes`, stacked on #1067): the web DOM
  backend, the logic prototype, and the scripts that measured both.
- **Question:** what does it take for no Oxy app to run on React, React Native or React DOM, on
  any platform, and in what order, so that nothing gets worse on the way?

## Context

ADR 0003 decided native: `.bloom` compiles to Kotlin + Compose and to Swift + SwiftUI, with no
JavaScript on the device. It left two things on React:

- **The web.** `.bloom` compiles to TypeScript over the language runtime
  (`packages/bloom-language`). The runtime draws through React: `render.tsx` (4,385 lines) and
  `node.ts` (6,323) turn nodes into Bloom's React Native components, which react-native-web
  draws into the DOM.
- **The app code and its libraries during the migration.** Mention is React Native + Hermes, with
  four Compose islands (feed, post detail, profile, notifications; Mention #2101, #2130, #2150,
  #2171; Bloom #1067, #1080). Its `.bloom` port ships in batches and is held on the runtime's size
  (Mention #2185; lang-runtime-split-1's #1138–#1143). The TypeScript libraries the app logic
  calls cannot be called from Kotlin or Swift.

Where each platform stands today:

| | Web | Android | iOS |
|---|---|---|---|
| UI | React DOM + react-native-web | React Native (Fabric, Hermes) + 4 Compose islands | React Native |
| `.bloom` backend | TypeScript | TypeScript; Kotlin in #1067 (lang-kotlin-1) | TypeScript; Swift in #1076, never built on a Mac |
| Measured without React | this ADR (prototype a) | ADR 0003: feed on screen 118 vs 320 ms, PSS ÷4.6 | not measured (needs the MacBook in hangar) |

## Inventory: what React and React Native give Mention today

Counted on Mention `main` (`b74ae3f71`), `packages/frontend`, without tests and fixtures: 969
TypeScript files, 137,484 lines, 518 of them `.tsx`, 157 route files under `app/`. "Files" is the
number of files that import the package.

| What | Today (files, uses) | Native replacement (Kotlin + Compose / Swift + SwiftUI) | Web replacement | State |
|---|---|---|---|---|
| **Rendering** | `react` (692 imports), `react-native` (421); hooks: `useCallback` 1,186, `useState` 775, `useMemo` 506, `useEffect` 377, `useRef` 286 | `.bloom` views on Compose / SwiftUI; hooks are `@State`, `.task`, `.onChange`; memoisation is the toolkit's | `.bloom` views on the DOM backend (below) | Android in #1067; iOS in #1076; web: prototype |
| **Bloom's UI kit** | `@oxy.so/bloom` (1,800 imports: theme, button, screen, toast, page-header…) | BloomUI per toolkit, about 90 node families and 200 modifiers (ADR 0003 N3) | BloomUI on the DOM (prototype: 9 nodes) | The largest item on every platform |
| **Navigation** | `expo-router` (14 files; 157 route files) | the `Routable` enum: the runtime's stack / Navigation Compose, `NavigationStack(path:)` | the same enum over the History API | Bloom router exists for React Native (phase F step 3) |
| **App shell** | Bloom `AppShell`, `Screen` (89 files) | BloomUI's shell on each toolkit | BloomUI's shell on the DOM | to build |
| **Over-the-air updates** | `expo-updates` (app config) | none for native code: store releases only (ADR 0003's accepted cost; **D4**) | not needed: the web always serves the latest | decision |
| **Push** | `expo-notifications` (2 files) | `Bloom.Notifications`: FCM, APNs, as `extern native` | Web Push | to build |
| **Deep links** | Expo Router + manifest | `Package.bloom` schemes → intent filters, universal links | URLs | done for React Native in phase F |
| **Storage** | `expo-sqlite` (3), async-storage (12), secure store | `BloomStorage` (Kotlin, phase F, done); Swift side to build | IndexedDB / localStorage | Android done |
| **Networking** | axios (4, leaving in Mention #2206), `fetch`, `socket.io-client` (4) | `HTTPClient` (Bloom); WebSocket over OkHttp / `URLSessionWebSocketTask`; Socket.IO's protocol in Bloom or a plain WebSocket on the server | `fetch`, `WebSocket` | `HTTPClient` exists; Kotlin externs written here |
| **Media** | `expo-image` (20), `expo-video` (15), `hls.js`, LiveKit (`@livekit/react-native`, WebRTC) | `BloomImage`, `BloomVideo` (Media3 / AVPlayer; android-11 lane); LiveKit's own Android and iOS SDKs as `extern native` | `<img>`, `<video>` + hls.js, livekit-client | partial |
| **Gestures, animation** | Reanimated (8), Gesture Handler (6), keyboard controller (2), Lottie | Compose and SwiftUI gestures and animation; lottie-android, lottie-ios | pointer events, CSS transitions, dotlottie-web | toolkit-native |
| **WebView** | `react-native-webview` (1) | Android `WebView`, `WKWebView` | `<iframe>` | small |
| **TypeScript libraries** | see the next table | **the crux**: native code cannot call TypeScript | the DOM backend calls TypeScript as today | see below |

The TypeScript libraries the app logic depends on:

| Library | Mention files | What Mention uses | Size | Replacement |
|---|---|---|---|---|
| `@oxy.so/services` | 210 | `useAuth` (196 imports), `OxyAuthPrompt` (31), `useOxy` (10), follow hooks, `OxyProvider` | 56,193 lines (most of it React UI: sign-in, account dialogs, switcher) | UI: BloomUI screens in Bloom. Hooks: `@Observable` models in Bloom |
| `@oxy.so/core` | 242 | `logger` (172 imports), `getNormalizedUserHandle` (49), types, `OxyServices.createLinkedClient` (Mention's `utils/api.ts`) | 62,628 lines without server code | the client lane in Bloom (prototype b); crypto through the platforms' |
| `@tanstack/react-query` | 136 | `useQuery` 96, `useQueryClient` 54, `useMutation` 36, `useInfiniteQuery` 19 | — | BloomData: `@Model`, queries, optimistic actions (ADR 0002 §3) |
| `react-i18next` / `i18next` | 315 | `useTranslation` 312 | — | the standard library's `Localization`: catalogs checked at compile time |
| `zustand` | 23 (20 stores) | `create` | — | `@Observable` classes |
| `@mention/shared-types` | 257 | `HydratedPost` (38), `PostUser` (17), … | 11,958 lines | `Codable` structs generated from the contracts (OpenAPI) |
| Product SDKs (`@peable.to`, `@mercaria.co`, `@clarity.surf`, `@syra.fm`, `@gemies`, Allo, Homiio, Vibbr) | 1–12 each | clients of their APIs | — | the same path as `@oxy.so/core` |

## The crux: TypeScript libraries on native

A Kotlin or Swift program cannot call TypeScript. Three ways out, measured where they could be:

### A. Write the library in Bloom, compile it per platform (prototype b)

`crates/native/tests/jvm/linked-client` is one `@oxy.so/core` call path in Bloom, 203 lines in
four files:

- `OxySession` (an `actor`): the access token and its expiry; refreshed a minute ahead of expiry
  (core's `TOKEN_REFRESH_LEAD_SECONDS`); a refresh shared by the callers that saw the same stale
  token (core's `tokenRefreshPromise`).
- `LinkedClient`: core's `createLinkedClient`, which Mention's `utils/api.ts` wraps: every request
  signed and sent with the reader's `Accept-Language`; after a 401, one refresh and one retry.
- Mention's feed page (`HydratedPost`'s fields a row draws) as derived `Codable`, and
  `feedService.getFeed`'s read.
- The conformance steps themselves, in Bloom.

bloomc compiled it to TypeScript and bloom-native to Kotlin, with no change to the source between
them. Both ran against a mock Oxy auth server and Mention API (`bench/noreact/logic/run.sh`; the
Kotlin on the JVM, with ICU4J standing in for `android.icu`):

| Step | TypeScript backend | Kotlin backend |
|---|---|---|
| A token one minute from expiry: refreshed ahead, then the page | 20 posts, 1 refresh | 20 posts, 1 refresh |
| A revoked token: the 401, one refresh, the retry | 20 posts, cursor `c1-next`, 1 refresh | same |
| Five `async let` reads with a revoked token | **5 in flight at once**, 1 refresh | **1 in flight at once**, 1 refresh |
| The same five reads started concurrently by the host | 1 refresh | **5 refreshes** |
| Decode a 200-post page (68 KB), median of 5 × 50 | V8 0.20–0.39 ms | JVM 0.32–0.67 ms |
| The same decode, the TypeScript output on Hermes bytecode | 0.88–0.94 ms | — |
| Size | — | 125 KB of JVM classes for the program, 385 KB for the standard library it compiled with (before R8) |

Host x86_64 machine, noisy (the decode ranges are three runs). ART on a phone will differ from
HotSpot; the measurement that decides speed is on the Pixel 8a.

What the run found, all of it the backends' and none of it the approach's:

1. **`async let` runs in sequence on Kotlin.** The Kotlin backend writes `val a = feed(shared)`;
   TypeScript starts all five. Same results, five times the latency.
2. **Actors mean two things.** The TypeScript runtime queues an actor's `async` method until it
   ends, awaits included (`actorIsolatedAsync`), so five callers share one refresh. Kotlin's
   `BloomActor` (`withContext(limitedParallelism(1))`) is reentrant at each suspension, as Swift's
   actors are, so five callers each refresh. The same source is correct on one backend and not on
   the other. The spec has to pick one (**D3**).
3. **The Kotlin standard library is not there for concurrency and HTTP yet.** Concurrency's
   extern types (`TaskHandle<T>`, `Pending<T>`, `Channel<T>`) are emitted as non-generic `Any?`
   aliases, and `spawn`, `awaitAll`, `actorQueue` have no Kotlin side; the HTTP externs had none
   either (`HttpExterns.kt`, 55 lines, is in the prototype). The harness carries the part of
   Concurrency it reaches by hand.
4. **Two emitter gaps.** `catch let e as HTTPError` loses its cast (`catch (error: Throwable)`,
   then `error.status`), and `for _ in` emits Kotlin's experimental unnamed local. The source
   works around both, with a comment.

The conformance run is the tool that found them: one Bloom program, every backend, the same
lines. It belongs in CI for every backend (Swift's on the Mac).

### B. Port each library by hand, once per platform

Kotlin and Swift copies of core's client, react-query's cache and i18next's lookup. Each is a
third implementation that drifts from the TypeScript one and from each other, which is what A's
single source avoids. It is the right answer only for code that is the platform's own (the
Keystore, the Keychain, push registration), which is `extern native` already.

### C. An embedded JavaScript engine for the logic only

Measured on what Mention calls, `@oxy.so/core` 7.55.0's `OxyServices` with `createLinkedClient`:

| | |
|---|---|
| The bundle (esbuild, minified, ES2017 for Hermes) | 549 KiB, 169 KiB gzip; core itself 384 KiB, then `@noble/curves` 44, contracts 26, `buffer` 25 |
| As Hermes bytecode | 1.35 MB |
| The engine in today's APK (arm64) | `libhermesvm.so` 2.7 MB + `libjsi.so` 0.4 MB + `libc++_shared.so` 1.3 MB: about 4.4 MB per ABI |
| Loading it (host Hermes) | 2–3 ms over an empty script; 12 MB of process memory either way (the bytecode is mapped lazily) |

Beyond the bytes, it means a bridge: `fetch`, timers, crypto, storage and the session's events
implemented in Kotlin and in Swift for the engine, every call asynchronous across JNI/JSI, two
garbage collectors, two debuggers, and the TypeScript still written in React's terms in
`@oxy.so/services`, whose UI has to be rewritten anyway. On iOS, JavaScriptCore is in the system,
so the size is gone but the bridge is not.

### Recommendation

**A.** The libraries move to Bloom, as the app code does, and compile per platform:

- `@oxy.so/core`'s client lane (`HttpService`, the session and its refresh, `createLinkedClient`,
  the API namespaces Mention calls) becomes a Bloom module, `OxyCore`, in the oxy repo; its crypto
  goes through the platform (`extern native`: Android Keystore and `javax.crypto`, CryptoKit) or
  is ported where no platform API exists.
- `@oxy.so/services`' UI (sign-in, the account switcher, the dialogs) becomes BloomUI screens; its
  hooks become `@Observable` models.
- react-query → BloomData; i18next → `Localization`; zustand → `@Observable`; shared-types →
  `Codable` generated from the contracts.
- The TypeScript packages stay for third-party and TypeScript apps, **generated** from the Bloom
  source (bloomc already writes `.d.bloom.ts`), so there is one source, not two.

C stays a fallback for a third-party library that is not worth porting. Nothing in Mention's list
needs it.

## Native without React Native: phases and gates

The app host stops being React Native: `bloom build android|ios --target native` writes a plain
Gradle or Xcode app whose root is generated from `.bloom` (navigation, lifecycle, the Bloom
runtime in Kotlin and Swift). Four phases per platform; each one ships only through its gates.

| Phase | What changes | Leaves when |
|---|---|---|
| **N-P0 Islands** (now; ADR 0003 M1, M2) | Compose screens inside the React Native app (`BloomIslands`) | every gate below holds against today's build |
| **N-P1 Screen by screen** | more of Mention's screens become islands, route by route; their TypeScript dependencies move to Bloom first (A) | the screens a cold start and the tab bar reach are all native |
| **N-P2 Host swap** | the host becomes the Compose / SwiftUI app; the screens still in React Native are hosted inside it (`ReactRootView` / `RCTRootView`, ADR 0003 N4), React Native loaded only when one opens (**D6**) | no route needs React Native |
| **N-P3 React Native removed** | Hermes, React Native, Reanimated and the bundle leave the build | — |

Gates, measured on the Pixel 8a with ADR 0003's method (release builds, R8, `speed-profile`,
5 runs; this lane installs and launches only, the device lane measures with the owner's approval),
against the React Native build of the same commit. "Que nada empeore": a gate that fails blocks
the phase.

| Gate | N-P0, N-P1 | N-P2 | N-P3 |
|---|---|---|---|
| Cold start to content (launch → the feed's `.onAppear`) | no worse than React Native (320 ms in ADR 0003) | ≤ 200 ms | ≤ 150 ms (the bench: 118) |
| PSS idle / after the feed | no more than React Native + 5% | ≤ ½ of React Native's | ≤ ⅓ (the bench: 58 / 129 MB vs 258 / 412) |
| Janky frames, 30 flings at 120 Hz | ≤ React Native's (0.64%) | ≤ 0.3% | ≤ 0.2% (the bench: 0.06%) |
| Toggle: handler → committed update | ≤ React Native's (42 ms) | ≤ 15 ms | ≤ 12 ms (the bench: 7) |
| APK, arm64 | ≤ React Native's + 2 MB | ≤ React Native's | ≤ 15 MB (the bench: 1.4; Mention carries media, LiveKit, fonts) |
| Feature parity | each moved screen: its interactions, accessibility labels, deep links, analytics events, light and dark, font scales; on the emulator, then the device lane | the whole app's checklist | the whole app's checklist |
| Conformance | the conformance suite green on TypeScript and Kotlin (Swift on the Mac) | same | same |

iOS runs the same phases on the Mac lane, after the Swift backend's first build and measurement
(blocked on the MacBook in hangar).

## The web without React (prototype a)

**Proposal:** a web backend in which `.bloom` views compile to code that builds the DOM directly:

- **A view is a function called once.** It creates its `@State`s as signals, builds its DOM
  nodes, and returns them. There is no render, no virtual tree, no diff and no memo cache.
- **Fine-grained reactivity from the checker.** The compiler knows which reads are state. Every
  place a body reads state (a text, a control's value, a branch's key) is emitted as a getter the
  runtime binds with its own computation, so a write updates those nodes and nothing else. A
  `switch` or `if` on state is a branch that is rebuilt only when its key changes.
- **Real CSS from Bloom's tokens.** A modifier with a token value (`.padding(.md)`,
  `.corner(.lg)`, `.glass()`) is a class chosen at compile time. The stylesheet comes from the
  same sources as every backend: the scales of `spec/language.json` and the colour roles of the
  theme engine (`buildScopeVars`, the CSS variables the React path's `BloomProvider` sets). One
  glass material, as CSS. It is a static stylesheet, so a CSP of `style-src 'self'` holds.
- **The rest of the language does not change.** Structs, enums, extensions, `async`, `Codable`
  and the standard library are the TypeScript backend's output, imported as they are. Only the
  view lowering and the UI runtime are new.
- **Interop during the migration:** a DOM-backend view can be mounted from a React tree (one small
  host component calling `mount`), and a React subtree inside a DOM view, so the web can move
  screen by screen, as native does with islands.

**What was built.** `bloom-native emit --target dom` (`crates/native/src/dom.rs`, 927 lines), a
signals runtime (`runtime/web/reactive.js`, 183 lines), BloomUI's nodes on the DOM
(`runtime/web/ui.js`, 200 lines: stacks, scroll, text, progress, grouped sections and items,
toggle, button) and the stylesheet's generator (115 lines). It compiles the NativeBench screen
Settings → Notifications (the one ADR 0003 measured on Android) from the same `.bloom` source,
with no change. `tests/dom.rs` holds its shapes.

**How it was measured.** `bench/noreact/`:

- **Today's path** is the same `.bloom` file through main's bloomc (TypeScript), the language
  runtime, Bloom, react-native-web and React DOM, built from main's packages (`bun run build`)
  with esbuild as a production web export builds it: minified, tree-shaken, `browser`
  conditions, `.web.*` forks, a dynamic `import()` as its own chunk. Its root is bloomc's own
  (`single_root`: `BloomProvider`, `Screen`, the safe area, the gesture root).
- **The DOM backend** is the same file through `--target dom`, bundled the same way, with React
  aliased to a module that throws (the bundle does not reach it).
- Chrome (puppeteer), each run in a fresh context, 412 × 915. Runs interleaved. 20 taps on the
  "Likes" switch per run, 600 ms apart, as real input events. "Input to next paint" is the
  pointerdown's timestamp to the frame after the click's work; "Event Timing" is what INP is made
  of; "handler → `.onChange`" is the screen's own span, the same in both.

**Measured (2026-11-30).** The whole page:

| | React path (today) | DOM backend | |
|---|---|---|---|
| **JS before the first draw** | **2,829 KiB min, 919 KiB gzip** (6 chunks) | **7.5 KiB min, 2.9 KiB gzip** (1 chunk) | ÷316 gzip |
| of which: React DOM / react-native-web / Reanimated / Gesture Handler | 205 / 222 / 233 / 144 KiB | 0 | |
| of which: the language and Bloom | the rest (the web sheet alone 249 KiB) | runtime 4.0 KiB, the screen 2.5 KiB | |
| CSS | injected by JS | 18.7 KB static, 3.5 KB gzip (the whole theme's variables, light and dark) | |
| DOM elements | 146 | 83 | |

Mid-range phone conditions (CPU throttled 4×), 10 runs × 20 taps, medians:

| | React path | DOM backend | |
|---|---|---|---|
| First contentful paint | 1,018 ms | **150 ms** | ÷6.8 |
| Screen ready (its `.task` applied) | 1,004 ms (p95 1,406) | **80 ms** (p95 112) | ÷12.5 |
| JS heap after load, after GC | 11.88 MB | **1.17 MB** | ÷10 |
| JS heap after the 20 taps | 13.16 MB | **1.29 MB** | ÷10 |
| Tap: input to next paint, median / p95 / max | 79.6 / 125.1 / 230.7 ms | **13.3 / 20.8 / 34.8 ms** | ÷6 |
| Event Timing, worst interaction (what INP reports) | 232 ms ("poor": > 200) | **32 ms** ("good": < 200) | |
| Tap: handler → committed `.onChange`, median / p95 | 35.7 / 61.5 ms | **0.70 / 1.60 ms** | ÷50 |
| Per tap: script / style / layout | 170.6 / 26.3 / 9.6 ms | **2.9 / 9.6 / 1.0 ms** | |

Unthrottled (desktop CPU), 6 runs × 20 taps: first paint 238 vs **42** ms, ready 232 vs **19** ms,
input to next paint 14.9 vs **2.2** ms (p95 27.0 vs **4.0**), handler → `.onChange` 4.5 vs **0.1**
ms, script per tap 29.4 vs **0.5** ms; no interaction of the DOM backend reached Event Timing's
16 ms floor (React: 119 of 120). Idle, neither page runs any script.

Against lang-runtime-split-1's floor: after #1138 and #1141, Mention's first batch of 17 small
views still adds **480 KB minified (138 KB gzip)** to the web's `__common`, and the language's
root is 1,406 KiB untree-shaken on native after #1142. The DOM backend's whole page, its runtime
included, is **7.5 KiB minified (2.9 KiB gzip)**. That does not shrink the runtime-size problem;
it removes it: the runtime is a few kilobytes, and every node is a function an app pays for only
when it draws it.

**What the prototype is not.** One screen and nine nodes. No server rendering, no animation, no
right-to-left, no accessibility audit beyond the switch's role and name. Close to Bloom's
pixels (the same font file, tokens and theme; screenshots side by side), not held to pixel parity:
that is the web parity harness's job (`verify-parity-web.mjs` already compares two DOM trees'
computed styles). The React path was bundled with esbuild, not Mention's Metro export, so the
absolute bytes differ from Mention's; the ratio is the point. Desktop Chrome with throttling is
not a phone.

## Order and timing

What runs in parallel now, and the lanes to add:

| Lane | Does | Depends on | Estimate (agent-weeks) |
|---|---|---|---|
| lang-kotlin-1 (running) | the Kotlin backend (#1067), plus the four gaps above | — | as planned |
| android-11 (running) | video on Compose | — | as planned |
| lang-mention-24 (running) | Mention's `.bloom` port | — | as planned |
| lang-runtime-split-1, mention-diet-1 (running) | the React path's size, while it ships | — | until the DOM backend replaces it on the web |
| **lang-dom-1** (new) | the DOM backend in bloomc proper (`build web --renderer dom`), BloomUI on the DOM family by family, the parity harness against the React path, the React interop host | **D1** | 10–14 |
| **lang-conformance-1** (new) | one conformance suite run by every backend in CI; the concurrency semantics (**D3**): actors, `async let`, `Task` handles | **D3** | 2–3 |
| **oxy-core-bloom-1** (new, oxy repo) | `@oxy.so/core`'s client lane in Bloom (`OxyCore`), compiled to TS (the published package) and Kotlin; then the namespaces Mention calls | **D2**, **D5** | 6–8 |
| **oxy-services-bloom-1** (new, oxy repo) | `@oxy.so/services`' sign-in and account UI as BloomUI screens, its hooks as models | oxy-core-bloom-1, **D5** | 6–10 |
| **lang-native-host-1** (new) | N-P2 on Android: the Compose host, React Native hosted inside it for the screens left | #1067, **D6** | 4–6 |
| Mac lane (waiting) | the Swift backend's first build, the bench on SwiftUI, then iOS's phases | **the MacBook in hangar** | ADR 0003's N5 |

What blocks on the owner:

- **The MacBook in hangar.** iOS has no measurement at all: SwiftUI's lists, memory and the
  Swift backend (#1076) are unbuilt. Every iOS phase waits on it.
- **D1–D6** below.

## Risks

- **Three UIs become four implementations of BloomUI's contract**, briefly: React Native (until
  N-P3), Compose, SwiftUI and the DOM. The DOM one replaces React Native Web's, so the steady state
  is three, as ADR 0003 accepted.
- **Semantic drift between backends** is real, not theoretical: the prototype found two
  concurrency differences in 200 lines. Without the conformance suite in CI, ports will be
  wrong on one platform and right on another.
- **The libraries are big.** `@oxy.so/core` and `@oxy.so/services` are ~118,000 lines together.
  Porting them is the long pole for whole-app native, not the compiler.
- **The web's DOM backend has to reach everything React Native Web gives for free:** focus
  management, accessibility mapping, text input and IME, scroll restoration, the overlay stack,
  server rendering. Each is a BloomUI family to build and hold to the parity harness; AGENTS.rules
  records the hazards the React path already met (overlay stacking, CSP, scroll restoration), and
  each one needs its gate again.
- **No over-the-air updates for native code** (ADR 0003): a fix to native code waits on the
  stores.
- **The measurements here are a host machine's** (Chrome throttled, the JVM, host Hermes). The
  device numbers that gate the phases are the Pixel 8a's, taken by the device lane.

## Decision (proposed)

1. **React leaves every platform.** Native: Kotlin + Compose and Swift + SwiftUI hosts (ADR 0003),
   in the four phases above. Web: the DOM backend replaces React DOM and react-native-web.
2. **The libraries the app logic calls move to Bloom** and compile per platform (option A); their
   TypeScript packages are generated from the Bloom source. An embedded engine is a fallback for a
   third-party library, not the plan.
3. **One conformance suite, run by every backend in CI,** decides what the language means,
   concurrency included.
4. **Every phase ships through its gates;** a regression on any gate blocks it.

## Open decisions for the owner

- **D1. The web leaves React too,** through the DOM backend (recommended: yes; the prototype's
  numbers are ÷316 in JavaScript, ÷12 to a ready screen, ÷10 in memory, ÷6 in tap latency).
- **D2. The TypeScript libraries are written in Bloom** (option A, recommended) rather than run in
  an embedded engine (option C: about 4.4 MB of engine per ABI and a bridge on each platform).
- **D3. What an actor means.** Swift's meaning (reentrant at each `await`; single-flight work held
  as a `Task` handle in the actor) is what Kotlin and Swift do natively and what Swift developers
  expect. Today's TypeScript runtime serialises an `async` method to its end. Recommended: Swift's,
  with `Task` handles in the standard library on every backend, and the TypeScript runtime changed
  to match.
- **D4. Native code updates through the stores only** (ADR 0003's accepted cost), confirmed now
  that React Native leaves; content and configuration stay server-driven.
- **D5. Who owns `@oxy.so/services` and `@oxy.so/core` in Bloom:** the oxy repo, with the
  TypeScript packages generated from Bloom for third-party apps (recommended), or a Bloom-only
  fork beside the TypeScript ones.
- **D6. Android's host swap before every screen is Bloom** (recommended: React Native hosted
  inside the Compose app for the screens left, so the startup and memory gains arrive early), or
  wait until Mention is 100% Bloom.
