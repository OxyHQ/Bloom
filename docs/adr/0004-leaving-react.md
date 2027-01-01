> Historical decision. Superseded by [the React and Expo decision](0005-react-and-expo.md).

# ADR 0004: Leaving React

- **Status:** accepted (2026-11-30). The owner asked for it: "quiero dejar ya pronto React por
  completo, como hablamos", and decided D1, D2, D5 and D6 as recommended; D3 is main's ruling
  (Swift's actors on every backend). The owner rejected D4 as first proposed (store releases only):
  "¿no podemos tener nuestro propio sistema de actualizaciones al momento?", so D4 is **Bloom
  Updates**, below. Spanish summary: [0004-resumen-es.md](0004-resumen-es.md).
- **Builds on:** [ADR 0001](0001-bloom-own-language.md) (the language),
  [ADR 0002](0002-swift-grade-language-and-toolchain.md) (the 2.0 surface, the toolchain, leaving
  Expo) and [ADR 0003](0003-native-backends.md) (full native: Kotlin + Compose, Swift + SwiftUI).
- **Prototypes:** PR #1153 (`feat/bloom-noreact-prototypes`, stacked on #1067): the web DOM
  backend, the logic prototype, Bloom IR and the Bloom VM, and the scripts that measured them.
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
| **Over-the-air updates** | `expo-updates` against Oxy Updates (oxy-api, the expo-updates v1 protocol, signed manifests, channels, rollbacks) | **Bloom Updates** (D4, below): `.bloom` modules as signed Bloom IR, interpreted by the Bloom VM | not needed: the web always serves the latest | decided; prototype |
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

**Since (2026-11-30):** lang-kotlin-1 closed all four in #1160 (structured `async let`, the
Concurrency and HTTP runtime on Kotlin, catch casts), and D3 settled the actors as Swift's. The
session now holds its refresh as an in-flight `Task` that concurrent callers await, which is
correct under reentrancy. Rerun on #1160: the TypeScript and Kotlin backends print the same lines,
five reads in flight at once and one refresh, including when the host starts the five reads.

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

**Islands alone never unload React Native** (lang-native-android-12, from Mention's five islands:
Feed, Post detail, Profile, Notifications, Videos). An island renders React Native's state: its
props arrive as JSON through `BloomIslands.setProps` and its actions leave as intents, while React
Native keeps the shell (AppShell, the bottom bar and tab pager, headers, the composer's button),
navigation (expo-router's 138 route files, deep links, the panel router's sheets, Back), the data
(react-query's feeds and cache, the zustand stores, the optimistic like, repost, save and follow),
auth and network (`useAuth`, the linked client, `useFollow`, sockets), every other screen and
sheet, and the platform (push, OTA, the share intent, PiP, camera, LiveKit). So N-P1 leaves, and
N-P2 can start, only when two things exist:

1. **Native screens own their data:** BloomData models and queries, and `@oxy.so/core`'s client in
   Bloom (oxy-core-bloom-1), so a native screen reads and writes the API itself instead of being
   fed props.
2. **Native navigation in the runtime:** Navigation Compose behind `NavigationStack` and
   `Routable`, and the tab bar, pager and sheets in Compose. Gate: a native screen pushes another
   native screen with nothing of React Native in between.

Then routes move in traffic order (Home, Videos, Notifications, Post detail and Profile are islands
already; compose, search, settings and the rest next), each deleting its React Native file; and at
N-P3 push, the share intent, PiP and LiveKit become `extern native`. Each screen has found one or
two language or runtime gaps so far (Videos alone: the paging list, #1163 and #1164; a linear
gradient; `.allowsHitTesting` and the scrubber's progress bar on Kotlin; a view method passed as a
function value; a class held in `@State` written as a struct), which is what the conformance suite
is for. Measured so far on the Pixel 8a, Notifications' island (Mention #2171): 34 MB less PSS, and
0.16–0.22% janky frames against React Native's 0.36–0.70%.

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

## Bloom Updates: our own instant updates for native apps (D4)

The owner's requirement: native apps update **at once**, without a store release, as the
React Native apps do today through Oxy Updates. Native code cannot be downloaded (both stores
forbid it); interpreted code can. So the plan is Shorebird's model, on Bloom's terms: the store
build is ahead-of-time compiled, and a patch replaces `.bloom` functions with **Bloom IR**
interpreted by a small **Bloom VM** compiled into the app.

### What the stores allow (read 2026-11-30)

- **Apple, Developer Program License Agreement 3.3.1(B):** "an Application may not download or
  install executable code. Interpreted code may be downloaded to an Application but only so long
  as such code: (a) does not change the primary purpose of the Application by providing features
  or functionality that are inconsistent with the intended and advertised purpose of the
  Application (b) does not bypass signing, sandbox, or other security features of the OS; and (c)
  for Applications distributed on the App Store, does not create a store or storefront for other
  Applications." 3.3.1(C) adds that features may not be *unlocked* through other distribution
  mechanisms.
- **Apple, App Review Guideline 2.5.2:** apps "may not download, install, or execute code which
  introduces or changes features or functionality of the app". Read with 3.3.1(B), this is what
  every code-push system works within (Expo Updates, CodePush, Shorebird, whose FAQ cites
  3.3.1(B)): fixes and changes within the reviewed app's purpose ship over the air; a new feature
  that changes what the app is goes through review. iOS also gives an App Store app no JIT, so the
  VM is a pure interpreter there (Shorebird does the same on iOS).
- **Google Play, Device and Network Abuse:** "An app distributed via Google Play may not modify,
  replace, or update itself using any method other than Google Play's update mechanism. Likewise,
  an app may not download executable code (such as dex, JAR, .so files) from a source other than
  Google Play. This restriction does not apply to code that runs in a virtual machine or an
  interpreter where either provides indirect access to Android APIs (such as JavaScript in a
  webview or browser)." Bloom IR reaches Android only through the AOT runtime's natives: indirect
  access, by construction.

So the rules hold if (1) the IR is interpreted, never compiled to machine code on the device; (2)
it calls only what the store build already contains (no new natives, permissions or entitlements
in a patch); (3) every package is signed and verified against a key in the store build; (4) a
patch stays within the app's purpose. (1)–(3) are mechanical and the toolchain enforces them; (4)
is a release policy the patch's PR declares.

### The architecture

- **AOT by default, interpreted only where patched.** A store build is all ahead-of-time Kotlin
  and Swift (ADR 0003), so an app without a patch pays nothing. Each build also records its
  **ABI**: every function and type of every `.bloom` module, and every native the runtime exports.
  A patch is the IR of the functions that changed; on launch the VM binds them over the AOT ones
  (the AOT function's entry checks one table slot), and everything unchanged stays AOT.
- **What never leaves AOT:** the Bloom runtime and the VM itself; BloomUI's node implementations
  on Compose and SwiftUI; the standard library (JSON parsing and `Codable`'s leaves, HTTP, storage,
  crypto, time and `Intl`, images and video, text); virtualized lists, gestures and animation
  drivers; the theme and glass engines; the app host and navigation. A patch calls these as
  natives. What can be patched: any `.bloom` function of the app's modules, views' bodies
  included (a body evaluated by the VM still draws through the AOT nodes).
- **The VM:** one per platform, so a native call is a plain call (Kotlin on ART, Swift on iOS; a
  shared C or Rust VM would pay JNI on every node). One IR specification and one conformance suite
  for both, run in CI next to the backends'. The VM works on the AOT values directly through
  type tables the compiler generates (a struct's fields by index, its constructor), so patched and
  unpatched code exchange values without conversion.
- **Packages:** a manifest (app, store build ID, channel, patch number, each module's SHA-256),
  signed with Ed25519 by CI (trusted publishing, oxy ADR 0057); the public key is compiled into
  the store build, and the device rejects anything unsigned or for another build. Modules are
  zstd-compressed, as deltas against the previous patch where smaller.
- **Delivery:** Oxy Updates, extended rather than replaced: it already has channels,
  `runtimeVersion` (here: the store build ID), signed manifests, rollbacks and trusted publishing.
  Its assets move from the S3 media bucket to **Cloudflare R2 behind Cloudflare's CDN** (the
  Cloudflare-first goal). The app checks on launch and on foreground.
- **"Al momento":** a patch downloads in the background and applies at the next safe point,
  without a restart: a screen's functions are rebound between frames when none of them is on the
  stack, so a screen that is open redraws with the new code and keeps its state (state lives in
  `@State` and models, not in code). A patch that changes a model's stored fields applies on the
  next cold start (its values would not fit the old layout).
- **Rollback:** a patch that crashes within its first launches is reverted to the previous one
  on the device and reported; the server has a kill switch per patch and staged percentages per
  channel, as Oxy Updates' rollbacks do today.
- **Web:** nothing to add. A deploy is the update.

### Measured: the interpreter against AOT (prototype)

`bloom-native emit --target ir` compiles a package's non-view code to Bloom IR
(`crates/native/src/ir.rs`); `runtime/vm/BloomVM.kt` interprets it, calling the AOT standard
library as natives. `tests/jvm/vm-bench` is real screen code: Settings → Notifications' toggle
logic (`setting`, `isOn`, `==`), the feed rows' model (`liked`, `age`) and Mention's feed page
decode, each looped in Bloom. The same source ran AOT (the Kotlin backend), interpreted (the VM)
and, for reference, on Hermes (the TypeScript backend, today's interpreted engine), with equal
checksums. Host x86_64; JVM medians of 15 after warm-up, three runs; Hermes and V8 medians of 7.

| Per operation | AOT (Kotlin, JVM) | Bloom VM (prototype) | Hermes bytecode (today's engine) | V8 (JIT) |
|---|---|---|---|---|
| A toggle's logic | 0.022–0.035 µs | 0.35–0.51 µs (×15) | 0.085 µs | 0.020 µs |
| A feed row's model | 0.20 µs | 0.66–0.78 µs (×3.6) | 0.24 µs | 0.020 µs |
| Decoding a 200-post page (68 KB, JSON parse included) | 660–720 µs | 900–1,020 µs (×1.4) | 480 µs | 200 µs |
| The module (all of the above) | — | 4 KB of IR | — | — |

Reading it:

- **The interpreter is slower than AOT, as expected, and it does not matter at this size.** A
  toggle's own code is a third of a microsecond interpreted, against a frame of 8,300 µs at
  120 Hz and ADR 0003's 7 ms from the switch to the committed update. A row's model is under a
  microsecond, and a fling binds a few new rows per frame. The decode is dominated by the AOT
  JSON parser, so interpreting its glue costs ×1.4.
- **The prototype VM is naive** (a boxed `Any?` stack, a `when` dispatch, no inline caches) and
  is 2–4× slower than Hermes' interpreter on the same code. A production VM with unboxed
  integers and quickened opcodes should reach Hermes' speed, which is the cost React Native
  apps pay for *all* their code today; here only patched functions pay it.
- **Not measured yet:** a view's body interpreted while Compose draws it (recomposition through
  the VM), and the Swift VM on an iPhone (no JIT for the VM's own code there either: it is AOT
  Swift). Both are the next measurements, on the Pixel 8a (with the device lane) and the Mac.

### The gates ("que nada empeore")

- A store build with no patch is the AOT build: its gates are the phases' gates above.
- **A patch ships only if the patched build passes the same Pixel 8a gates** (cold start, PSS,
  frames, tap latency) against the store build it patches, run by CI on the patch candidate before
  any rollout, plus the conformance suite on the VM.
- Interpreted hot paths are the compiler's to refuse: a patch that would put a list's row
  composition or a per-frame function in the VM above a budget (measured per function in CI) is
  flagged, and goes to the store instead.
- Rollout: 1%, then 10%, then everyone, each stage watching crash-free sessions and the gates'
  field metrics; any regression rolls back.

## Order and timing

What runs in parallel now, and the lanes to add:

| Lane | Does | Depends on | Estimate (agent-weeks) |
|---|---|---|---|
| lang-kotlin-1 (running) | the Kotlin backend (#1067; the four gaps above closed in #1160) | — | as planned |
| android-11 (running) | video on Compose | — | as planned |
| lang-mention-24 (running) | Mention's `.bloom` port | — | as planned |
| lang-runtime-split-1, mention-diet-1 (running) | the React path's size, while it ships | — | until the DOM backend replaces it on the web |
| **lang-dom-1** (new) | the DOM backend in bloomc proper (`build web --renderer dom`), BloomUI on the DOM family by family, the parity harness against the React path, the React interop host | **D1** | 10–14 |
| **lang-conformance-1** (new) | one conformance suite run by every backend in CI; the concurrency semantics (**D3**): actors, `async let`, `Task` handles | **D3** | 2–3 |
| **oxy-core-bloom-1** (new, oxy repo) | `@oxy.so/core`'s client lane in Bloom (`OxyCore`), compiled to TS (the published package) and Kotlin; then the namespaces Mention calls | **D2**, **D5** | 6–8 |
| **oxy-services-bloom-1** (new, oxy repo) | `@oxy.so/services`' sign-in and account UI as BloomUI screens, its hooks as models | oxy-core-bloom-1, **D5** | 6–10 |
| **lang-native-host-1** (new) | native navigation in the runtime (Navigation Compose behind `NavigationStack`/`Routable`; the tab bar, pager and sheets in Compose), then N-P2 on Android: the Compose host, React Native hosted inside it for the routes left, started lazily | #1067, oxy-core-bloom-1 and BloomData for the screens' data, **D6** | 4–6 |
| **lang-ir-1** (new) | Bloom IR as a specification and in bloomc (every construct, views' bodies, the ABI record of a store build, the patch compiler and its checks) | — | 6–8 |
| **lang-vm-android-1** (new) | the Bloom VM on ART: unboxed values, quickening, AOT type tables, rebinding at safe points; the VM conformance suite; recomposition through the VM measured on the Pixel 8a | lang-ir-1 | 6–8 |
| **lang-vm-ios-1** (Mac lane) | the Bloom VM in Swift, the same suite, measured on an iPhone | lang-ir-1, **the MacBook in hangar** | 5–7 |
| **oxy-updates-bloom-1** (new, oxy repo) | Oxy Updates serving Bloom IR packages: Ed25519 manifests, store-build IDs, deltas, staged rollout and kill switch, assets on R2 + Cloudflare CDN | — | 3–4 |
| **bloom-updates-client-1** (new) | the device side: check, download, verify, stage, apply at a safe point, crash rollback; `bloom publish patch` with the patch gates in CI | lang-vm-android-1, oxy-updates-bloom-1 | 4–6 |
| Mac lane (waiting) | the Swift backend's first build, the bench on SwiftUI, then iOS's phases | **the MacBook in hangar** | ADR 0003's N5 |

What blocks on the owner:

- **The MacBook in hangar.** iOS has no measurement at all: SwiftUI's lists, memory and the
  Swift backend (#1076) are unbuilt. Every iOS phase waits on it.
- **The release policy for patches** (what a patch may change within the app's purpose), which
  the patch's PR declares and App Review may still judge.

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
- **Store policy.** Bloom Updates stays within 3.3.1(B) and Play's interpreter exception by
  construction (interpreted, natives only, signed), but Guideline 2.5.2's wording is broad: a patch
  that adds a feature outside the reviewed purpose risks the app. Patches are for fixes and changes
  within the app's purpose; new features go through review.
- **Interpreted hot paths.** A patch can move a hot function into the VM. The patch gates measure
  it before rollout, and the compiler flags per-frame functions.
- **Two VMs** (Kotlin and Swift) to keep in step with the IR and with each other: one
  specification, one conformance suite, both in CI.
- **The measurements here are a host machine's** (Chrome throttled, the JVM, host Hermes). The
  device numbers that gate the phases are the Pixel 8a's, taken by the device lane.

## Decision

1. **React leaves every platform.** Native: Kotlin + Compose and Swift + SwiftUI hosts (ADR 0003),
   in the four phases above. Web: the DOM backend replaces React DOM and react-native-web.
2. **The libraries the app logic calls move to Bloom** and compile per platform (option A); their
   TypeScript packages are generated from the Bloom source. An embedded engine is a fallback for a
   third-party library, not the plan.
3. **One conformance suite, run by every backend in CI,** decides what the language means,
   concurrency included.
4. **Every phase ships through its gates;** a regression on any gate blocks it.
5. **Bloom Updates:** store builds are AOT; patches are signed Bloom IR interpreted by the Bloom
   VM, delivered by Oxy Updates from R2 + Cloudflare's CDN, applied at the next safe point, rolled
   back on crash, and held to the same gates before rollout.

## The owner's decisions (2026-11-30)

- **D1. The web leaves React too,** through the DOM backend: **yes.**
- **D2. The TypeScript libraries are written in Bloom** (option A), not run in an embedded engine:
  **yes.**
- **D3. What an actor means:** Swift's (reentrant at each `await`; single-flight work held as a
  `Task` handle), on every backend, with the TypeScript runtime changed to match: **main's ruling;
  lang-kotlin-1 has it.**
- **D4. Updates:** not store releases only. **Bloom Updates** (above): instant over-the-air
  patches as signed, interpreted Bloom IR.
- **D5.** `@oxy.so/core` and `@oxy.so/services` are written in Bloom **in the oxy repo**, and their
  TypeScript packages are **generated** from it: **yes.**
- **D6.** Android moves to a **native host early**, with React Native hosted inside it for the
  screens left: **yes.**
