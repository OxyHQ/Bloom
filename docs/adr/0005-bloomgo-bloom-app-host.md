# ADR 0005: BloomGO, the app that runs Bloom apps

- **Status:** proposed (2026-12-04). The owner approved the name **Atrium by Bloom** and asked for
  the ADR, a complete plan and the build, to production. **Renamed from Atrium on 2026-12-06:** the
  owner chose **BloomGO**, the way Expo Go is to `expo start`. Nothing under the old name had been
  released (no tag, no published package, no store build, no application id), so the rename is
  complete: no alias of `atrium://`, `bloom-atrium/1` or `bloom run atrium` exists. The decisions
  below are the original ones with the new name. Spanish summary:
  [0005-resumen-es.md](0005-resumen-es.md). Nothing in this record is built yet; the phases below
  say what each one needs.
- **Builds on:** [ADR 0003](0003-native-backends.md) (native backends),
  [ADR 0004](0004-leaving-react.md) (no React; **Bloom Updates**: signed Bloom IR interpreted by the
  Bloom VM) and [Bloom IR](../bloom-ir.mdx) (the format, the ABI record, the packages).
- **Question:** Bloom has no React, no TSX and no Expo. What is a developer's first five minutes:
  how does a `.bloom` project reach a phone without a Gradle or Xcode build per project, the way
  Expo Go does for Expo?

## Context

Today the only way to see a Bloom app on a phone is to build it: `bloom run android` generates a
Gradle project and builds an APK per app ([toolchain](../bloom-toolchain.mdx)), and `bloom build ios`
is a design for a Mac lane ([bloom build ios](../bloom-build-ios.mdx)). That is a build farm per
developer. Expo Go removed it for Expo: install one app once, scan a QR, the project's JavaScript
runs inside it. Bloom has the pieces for the same shape without JavaScript:

- A store build is AOT (Kotlin + Compose, Swift + SwiftUI) and contains the runtime, BloomUI's nodes,
  the standard library, the theme and glass engines and the app host.
- Bloom IR v1.1 is the interpreted form of any `.bloom` function, views' bodies included, with
  per-module SHA-256, an ABI record of what a build exports and a patch compiler (`crates/ir`).
- Stores allow it by the same rule that allows Bloom Updates (ADR 0004): interpreted code that calls
  only what the build already contains, within the app's purpose. BloomGO's purpose is running and
  testing Bloom projects, exactly Expo Go's.

What is on `origin/main` (2026-12-04, checked with the Bloom lane): the compiler's `crates/ir` (Bloom
IR, the VMBench fixtures), `crates/native` (the AOT Kotlin output with JVM conformance tests) and
`bloomc/src/updates.rs` (Bloom Updates' compiler side). What is **not**: the Android VM (draft
PR #1193, `feat/bloom-vm-android`, another lane's), any iOS VM, the Swift backend's first build, any
embeddable runtime that loads a project without a rebuild, and any dev server, manifest or launcher.
This ADR decides the shape so those lanes build toward it: BloomGO uses **the same IR bundle format
and the same VM as Bloom Updates, never a second runtime**.

## Decision

### D1. Name and positioning

**BloomGO** (first named Atrium by Bloom; renamed on 2026-12-06). An app of Oxy's Bloom family for
developers: a place to open Bloom projects. Store identity (to confirm with the owner before any store listing): application id
`so.oxy.bloomgo`, display name "BloomGO". It is a developer tool, listed as one, and says so
(guideline 2.5.2 and 3.3.1(B) positioning, as Expo Go's).

### D2. Engine: one prebuilt AOT shell plus the Bloom VM

BloomGO is a **store build like any Bloom app** (Compose on Android, SwiftUI on iOS, no JavaScript,
no React Native) whose app module is a **project host**: it downloads a project's Bloom IR, verifies
it and runs it on the **Bloom VM**, drawing through the AOT BloomUI nodes. Unlike a Bloom Updates
patch, which replaces a few functions of one app, BloomGO binds the **whole** project (every module,
every view body) and has no AOT code of its own to fall back to.

Rejected:

- *Hermes / React Native engine for BloomGO.* It would work sooner, but it builds a new product on
  the stack ADR 0004 leaves, and its output (TypeScript over React) is not what `bloom build` emits
  for native.
- *WebView rendering.* It loses native BloomUI (glass, Lens, native lists), which is what a
  developer is there to test.
- *Per-project native builds on a farm.* It costs money and is the loop BloomGO exists to remove.

### D3. What a project may use: the BloomGO runtime catalog

Like Expo Go's fixed set of native modules, BloomGO has a **runtime catalog**: the natives and
BloomUI nodes compiled into that BloomGO release, versioned as `bloomGoRuntime` (an integer, plus the
ABI record's hash). A project's manifest names the runtime it needs. A project whose
`Package.bloom` uses an `extern native` module, a binding module or a native outside the catalog
cannot run in BloomGO; `bloom run` (a full build, as today) is its dev client. `bloom check --go`
reports the first construct outside the catalog with the fix. The catalog grows by BloomGO releases
(the stores); projects never extend it.

### D4. The dev loop: `bloom run go`

1. `bloom run go` checks and compiles the package to IR and serves it from a **dev server** on
   the developer's machine (loopback by default; `--lan` binds the LAN).
2. It prints a **QR code** and a link, `bloomgo://<host>:<port>/<session>#<token>`. BloomGO opens it
   by scanning, by a pasted link or by the OS opening the scheme; recent projects are kept on the
   device.
3. BloomGO fetches the **manifest**, then each module, verifies the SHA-256 of every module against
   the manifest, and starts the project at its `.app` target's root view.
4. On every save the dev server recompiles the changed modules and raises the session's revision;
   BloomGO holds a long poll (`GET /poll?rev=N`, up to 25 seconds) that returns when the revision
   rises or the compile status changes, so a save reaches it at once with no WebSocket (a WebSocket
   can replace the poll later without changing the manifest). BloomGO downloads the changed modules and rebinds at the next safe point without a
   restart (ADR 0004's rule: no function of the changed modules on the stack, state in `@State` and
   models kept); a changed model layout restarts the project. A compile error is sent too and
   drawn by BloomGO as an error screen with the diagnostic, file and line, the project's last good
   state kept behind it.

`bloom run go` is also the terminal, as `expo start` is Expo Go's: a banner, the QR code (half blocks,
black on white, with a plain fallback), the link and address, a status line of the phones that are
polling (a poll may name its device and platform) and one line per rebuild with its time. On a
terminal it reads keys (`a` open on Android through `adb`, never an emulator; `r` reload; `c` clear;
`?`; `q`); on a pipe, in CI or with `--no-interactive` it prints lines only. See
[the quickstart](../bloomgo.mdx).

The session token is random per run, travels only in the link's fragment (not logged by servers or
proxies) and is checked by the server on every request, the poll included. The dev server serves
IR and assets of that session only, never source or other files, and refuses requests whose `Host`
or `Origin` is not its own.

### D5. Sharing: previews through Oxy Updates

`bloom publish preview` compiles the project to IR and publishes it as an **Oxy Updates** package on
a channel of the developer's own, signed with Ed25519, using the infrastructure ADR 0004 D4 already
plans (signed manifests, store-build IDs, channels, rollbacks, assets on Cloudflare R2 behind the
CDN): no new service and no new cost. The result is a link `bloomgo://p/<id>` and an `https` link
for the Oxy domain the owner confirms. A preview package is accepted only for the
`bloomGoRuntime` the installed BloomGO declares and only for a publisher key the preview's
channel names; a development session (D4) carries no signature, is only ever accepted from the
link's own host, and is shown to the person with its host in the project bar.

### D6. Manifest and bundle

Format `bloom-go/1`, JSON, deliberately close to ADR 0004's patch manifest so one verifier
serves both:

```json
{
  "format": "bloom-go/1",
  "project": { "name": "Demo", "version": "0.1.0", "icon": "assets/icon.png" },
  "runtime": { "bloomgo": 1, "abi": "sha256:…", "ir": "1.1" },
  "entry": { "module": "Demo", "view": "App" },
  "modules": [{ "name": "Demo", "path": "ir/Demo.bir", "sha256": "…", "size": 4096 }],
  "assets": [{ "path": "assets/icon.png", "sha256": "…", "size": 1024 }],
  "source": { "kind": "dev", "session": "…" },
  "signature": { "alg": "ed25519", "keyId": "…", "value": "…" }
}
```

`signature` is absent for a `dev` source and required for a `preview` one. A development session
sends modules as they are (`"encoding": "identity"`); a preview's may be zstd-compressed, as ADR
0004's patch packages are (a bundle names its encoding per module, and a device refuses one it does
not know). The server sends `ETag`s and BloomGO sends `If-None-Match`, so a save downloads only the
changed modules.

### D7. Sandbox, identity and privacy

- **A project is a guest.** It gets a storage namespace of its own (key and value, files, caches)
  deleted with the project, no access to BloomGO's own data or to another project's, and no native
  outside the catalog. Network access is the standard library's `HTTPClient`; BloomGO shows the
  hosts a running project contacts in its debug sheet.
- **Zero cookies, no persistent third-party cookies, no iframes** (the platform rules). A project
  that wants an Oxy session uses its registered `clientId` through the standard sign-in dialog
  (`OxyAccountDialog`); a project written by an outside developer is a third-party app and its
  scopes go through ordinary OAuth consent, whereas Oxy's own apps run with the first-party
  registry's rules and BloomGO never asks the person for permissions for them.
- **BloomGO's own sign-in is optional** and uses the Oxy identity (Commons): it is needed only to
  publish previews and to keep a project list across devices. Running a dev session needs no
  account.
- **No IP is stored** by the preview service (`hashedIpKey` for rate limits, as everywhere), and the
  dev server writes nothing about the device. (Added 2026-12-06: a poll may carry the device's name
  and platform for the developer's own terminal; the server keeps it in memory while the poll is open
  and ten seconds after, and never logs or stores it.)
- **The camera** is used only to scan a QR, on the person's tap, with the OS prompt; a pasted link is
  the alternative.
- **Signing keys** are never in the repository: the Ed25519 publishing key and the Android upload
  key are CI secrets (ADR 0004: trusted publishing).

### D8. Distribution

| Channel | Android | iOS |
|---|---|---|
| Internal builds | A signed APK attached to a GitHub Release by CI (free, sideload) | Not possible without the Apple program |
| Testers | Google Play internal testing | TestFlight |
| Public | Google Play | App Store |
| Updates of BloomGO itself | Store updates; a new native or BloomUI node is a new `bloomGoRuntime` | the same |

BloomGO itself is AOT and never self-updates (store rules); projects update live through D4 and D5.
A BloomGO that does not support a project's `runtime.bloomgo` says which version to install.

### D9. CI and cost

GitHub Actions on Bloom's runners: Linux for the Android build (Seldon's pool first, as the other
Bloom workflows), macOS for iOS (free: the repository is public). Nothing runs on a developer's or
the owner's machine. No paid EAS, no new paid service. The preview service is Oxy Updates on the
existing deployment; its objects go to R2.

## Phases and acceptance

| Phase | Delivers | Acceptance | Depends on |
|---|---|---|---|
| **A0** | This ADR (the manifest format is D6) and the task-index row | Merged through the queue | — |
| **A1** | Compiler side: `bloom ir --go` produces the bundle (manifest + modules); `bloom run go` dev server with QR, tokens, ETags and a long poll. **Done** (#1683); assets and `bloom check --go` come with the catalog (A3) | Rust tests: a bundle verifies; a tampered module, a wrong token and a foreign `Host` are rejected; a save re-serves only the changed module; CI green | `crates/ir` (on main) |
| **A2** | The loader and verifier in Kotlin (`so.oxy.bloom.go`, **done**, #1685, held by a JVM conformance against a local server), then the BloomGO Android shell: scan/paste/open a link, recent projects, error screen, project bar | A JVM test of the loader (fetch, verify, reject, cache) with a fake server; a Gradle build of the shell in CI; the APK as a CI artifact | A1 |
| **A3** | The Bloom VM on ART binds a whole project (PR #1193, draft, another lane's) and BloomGO runs the `Demo` example from a QR | An emulator job in CI runs `Demo` from the dev server and asserts its first frame's semantics; the owner's Pixel 8a confirms the real device | A2, **PR #1193 merged** |
| **A4** | The live loop: rebinding at safe points, error screens, restart on a model-layout change | The emulator job edits a view and asserts the redraw without a restart and that state is kept | A3 |
| **A5** | `bloom publish preview` and Oxy Updates serving BloomGO packages (oxy repo: oxy-updates-bloom-1) | A preview published from CI opens in the emulator; a tampered package and a wrong runtime are rejected; rollback and kill switch work | A3, oxy-updates-bloom-1 |
| **A6** | Android distribution: the APK on a GitHub Release by CI, then Play internal testing | The release workflow's artifact installs and runs `Demo` on a device; Play steps are owner-only (below) | A3 |
| **A7** | iOS: the SwiftUI shell, the Swift VM, TestFlight | Blocked: no iOS VM exists and the Swift backend has never been built on a Mac; owner-only Apple steps | A2, **lang-vm-ios-1**, the Mac lane |
| **A8** | Docs: `docs/bloomgo.mdx` (the protocol and a getting-started), the toolchain doc's `bloom run go` row, the docs site page | The task index routes "run a project on a phone" here | A1 |

"Works 100% in production" for a phase means its acceptance is met **and** the artifact it ships
is the one in the channel (a merged release, a deployed service, a Play track). What a CI emulator
cannot show (real touch, glass and Lens on hardware, performance) is verified on the owner's device
and is reported as unverified until it is.

## Shape constraints

Bloom is one language and one UI kit. BloomGO adds **no new npm package and no new public subpath**
without the owner's say-so: the compiler side (A1) lives in the existing `bloom-language-compiler`
crates and `bloom` command (`bloom run go`, `bloom publish preview`, `bloom check --go`); the
shell (A2, A3) is an app target of its own in the repository, built by CI and shipped as a store
artifact, not a published package. If a phase turns out to need a package or an `exports` entry, it
stops and asks.

## Blocking, in order

1. **A3 and A4 block on PR #1193 (the Android VM)**: no project runs in BloomGO before it merges.
2. **A5 blocks on `oxy-updates-bloom-1`** (the oxy repo's Oxy Updates lane).
3. **A7 (iOS) blocks on an iOS VM, the Swift backend's first build and the MacBook in hangar.**
4. **A6's Play steps and A7's Apple steps block on the owner's accounts** (below).
A0, A1 and A2 block on nothing.

## Owner-only items

- **A Google Play developer account** (one-time fee) for Play internal testing and production;
  until then BloomGO is a sideloaded APK from a GitHub Release.
- **The Apple Developer Program** (yearly fee), **the MacBook in hangar** for the Swift backend's
  first build, and the App Store and TestFlight listing.
- **The public domain** for the `https` link (the Oxy domain to use) and the `bloomgo://` scheme
  registration is ours.
- **The Ed25519 publishing key and the Android upload key** as GitHub secrets, generated by the
  owner or under their review.
- **The patch release policy** of ADR 0004 and App Review's reading of a developer-tool app.
- **Positioning check:** any store text that calls BloomGO something other than a developer tool.

## Risks

- **The VMs are the long pole.** A3 and A4 wait on the Android VM (PR #1193, still a draft) and A7 on
  an iOS VM that does not exist; BloomGO cannot run a project before them. A1 and A2 are useful earlier
  (the protocol, the loader, the tests) and are built first.
- **Interpreted whole projects are slower than AOT**; BloomGO is for development and sharing, never
  a production runtime, and says so. The VM's per-frame budget gates are ADR 0004's.
- **The catalog limits projects**, as Expo Go's does; the dev-client path (`bloom run`) is the
  answer, not growing BloomGO's catalog per project.
- **A dev server on the LAN** is an attack surface: loopback by default, tokens in the fragment,
  `Host` and `Origin` checks, IR and assets only.
- **Store review** may read BloomGO as a store for apps (3.3.1(B)(c)); previews are a developer's own
  channel, not a catalog, and BloomGO has no browse or search.
- **Name collisions:** "Go" is also a programming language and "Expo Go" is another app's name; the
  store listing, the application id and the domain are checked by the owner before the first
  listing.

## Decision

1. **BloomGO** is an AOT store app hosting the Bloom VM, running whole projects as Bloom IR.
2. **Expo Go's model, without JavaScript:** a runtime catalog (`bloomGoRuntime`) and `bloom run` as
   the dev client for anything outside it.
3. **`bloom run go`** serves a project over a token-protected dev server by QR or link, with a
   live loop; **`bloom publish preview`** shares through Oxy Updates.
4. **One manifest format** (`bloom-go/1`), a sibling of ADR 0004's patch manifest.
5. **Build order follows what exists:** protocol and loader first (A0–A2), the VM-dependent phases
   as the VM lanes land, Android before iOS.
