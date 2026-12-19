# Bloom

Bloom is a declarative programming language for apps; **BloomUI** is its declarative UI framework. The compiler (`bloom`, Rust) builds `.bloom` packages for Android (Jetpack Compose) and the web (the DOM, no React); iOS (SwiftUI) and OxyOS come later. Start with [the toolchain guide](docs/bloom-toolchain.mdx) (`bloom.json` and modules by folder, ADR 0012; `Package.bloom` with `Sources/`; `bloom new|check|build|run|test`) and [hot reload](docs/dev-hot-reload.mdx) (`bloom dev web`, `bloom dev android`).

Words: a bar at the top or bottom of a screen is a **toolbar**, never a header or footer ([toolbar naming](docs/toolbar-naming.md)). Bloom is the language, BloomUI its UI framework.

## Layout

| Path | What it is |
|---|---|
| `compiler/` | the compiler and the `bloom` CLI (Rust crates in `compiler/crates`, the spec in `compiler/spec/language.json`, the npm package `@oxy.so/bloom-language-compiler`) |
| `runtime/web/` | the browser runtime (TypeScript) the compiler embeds: `src/` the DOM renderer, `text/` the text helpers, `design-tokens/`, `scripts/` its generators |
| `runtime/android/`, `runtime/ios/` | the Compose (Kotlin) and SwiftUI runtimes the native backends emit against |
| `runtime/assets/` | fonts, avatar vectors and frames, the connection messages |
| `runtime/theme-engine/` | the colour engine written in Bloom |
| `runtime/editor-model/` | the block editor's headless model (TypeScript, until it is ported to Bloom) |
| `stdlib/` | the standard library (`.bloom`, with its native modules) |
| `ui/` | BloomUI's shared `.bloom` components (AppShell, Deck, Sidebar, SettingsDialog…), each module declared in its own `Sources/<Name>/Module.bloom` (a new module adds a file and never edits `ui/Package.bloom`; a new test target declares itself the same way, in `Tests/<Name>/Module.bloom` as `let module = Tests(dependencies: […])`, never as a `.tests(…)` line) |
| `examples/` | example packages (`Demo` is the `bloom new` shape) |
| `tools/` | the codemod, the VS Code extension and the grammars (tree-sitter, TextMate, highlight.js, Prism) |
| `docs/` | the language's docs and decisions ([`docs/adr`](docs/adr)) |

## Commands

| Command | Does |
|---|---|
| `bun run lint` | Read-only style and lint checks. |
| `bun run format` | Writes formatting. |
| `bun run typecheck` | Type checks. |
| `bun run test` | Tests. |
| `bun run check` | What CI runs: lint, typecheck and test together, never modifying files. |

Here `lint` is Biome (`lint:biome`) and cargo fmt and clippy (`lint:rust`), `format` is Biome and `cargo fmt`, and
`check` also runs the repository's guards (`validate:repo`, `validate:language`) in CI's order.

```bash
bun install                                         # per worktree
cargo test --workspace                              # the compiler (the Cargo workspace is the root)
cargo install --locked --path compiler/crates/bloomc --bin bloom   # the `bloom` command
cd compiler && bun run test                         # the compiler's full gate (needs `bun run build:addon`)
cd runtime/web && bun run test                      # the DOM runtime
cd runtime/web && bun run generate:dom --check      # its generated tables are current
bun run ship --wait                                 # ship this worktree's commits to main through the merge queue
```

## Map

- [`AGENTS.rules.md`](AGENTS.rules.md): the rules and measured hazards, by topic. Read the sections for the area you change.
- [`docs/index.mdx`](docs/index.mdx): the docs. The `.bloom` language: [guide](docs/bloom-language-guide.mdx), [spec](docs/bloom-lang-spec.mdx), [standard library](docs/bloom-stdlib.mdx) (generated from `stdlib/Bloom`).
- Editors read `.bloom` through `tools/tree-sitter-bloom`, whose CI step parses every tracked `.bloom` file: a syntax the compiler gains goes into its `grammar.js` in the same PR.

## Conventions

- Extend the existing Bloom component or owner; the consumer owns business data and actions. Why: a workaround in one place forks every other app.
- A change to the public API (a `public` declaration of `stdlib/` or BloomUI, `compiler/spec/language.json`, `bloom.json`'s keys) updates the page that documents it in the same pull request; CI's `Docs follow the public API` (`scripts/check-docs.mjs`) fails otherwise. A change no app sees says so with a line `Docs: none (why)` in a commit message (`bun run ship` (oxy-queue from @oxy.so/doctor, the one ship script every repository runs) puts the messages in the pull request's description) or the label `no-docs-needed`, then re-runs the failed jobs. A modifier added to or changed in the spec takes its parameters' names in `compiler/spec/modifier-signatures.json`, and `node compiler/scripts/generate-modifier-signatures.mjs` writes its `Signature:` line (its `--check` runs in CI). A new `docs/*.mdx` page goes into `docsInclude` (`bloom-language.docs.config.json`), or the site never publishes it. Why: BloomUI modules shipped without a page, and the index linked pages the site never synced.
- Generated files are edited only by their generator (each has a `--check`); CI fails a change to a `*.generated.*` file no generator writes (`scripts/check-generated.mjs`). Why: the next run overwrites a hand edit, and the paint engine was a bundle edited by hand for months after its sources were deleted.
- Edit in a `.worktrees/<name>` worktree, not the shared checkout; the pre-commit hook in `scripts/git-hooks` blocks shared-checkout commits. Why: `git add -A` captured other people's work.
- The shared checkouts (`<root>/{Bloom,Mention,oxy,Allo,Inbox}` on `main`; Gemies, Peable and FAIRWallet on `bloom`) are read-only mirrors of origin: nobody edits, commits, stashes or syncs there. One LaunchAgent, `scripts/update-mirrors.sh` (installed once with `bash scripts/install-mirror-updater.sh`), fetches and fast-forwards each of them every minute; a mirror with local changes, on another branch or not fast-forwardable is left untouched and named in `<root>/MIRRORS-STUCK.txt` (move that work to a worktree). Why: agents who edited or synced the shared trees by hand left stale copies that silently undid committed fixes.
- Build in your worktree's own `target/` (cargo's default there), never in a mirror: the mirror updater deletes `<root>/Bloom/target`, because a branch's compiler built there was taken for main's. The shared dev binary is only `rebuild-shared-binary.sh`'s, in `.android-build/bloom-toolchain/dev-dots-target`.
- No archives: never save a branch or a worktree as a bundle, patch or copy. An unmerged branch is either still useful (it gets a pull request) or superseded or abandoned (it is deleted). Why: archives piled up as unread copies (25 GB) nobody restored.
- The shared dev binary and the owner's dev servers (Mention on 4350, Gemies on 4317) are rebuilt and restarted only by `scripts/rebuild-shared-binary.sh`, which the mirror updater runs when Bloom, Gemies or the Mention tree it serves moved (`--no-restart` builds only): under a machine-wide lock (`.android-build/shared-binary.lock`) it refuses a mirror with edited files and a downgrade (the stamp's commit not in HEAD), builds from the Bloom mirror into `.android-build/bloom-toolchain/dev-dots-target`, writes `debug/bloom.stamp` (commit, time) for that source binary and restarts exactly one server per port. An app with a `toolchain` manifest uses its published compiler instead. The script prepares all frozen Bun installs before stopping anything and records the compiler and command per port in `dev<port>.stamp` beside its log. Never start `bloom dev web` on 4350 or 4317 by hand or from another binary. Why: agents restarted them with old binaries, and one built from an outdated tree served an old `floating.ts`.
- Layout is flow (stacks, `gap`, padding, sticky bars); never margins, offsets, `position: absolute`, `z-index` or spacer boxes. Verify layout in a real browser (the Pixel over CDP), not jsdom.

## Boundaries

Never:
- Remove a measured hazard from `AGENTS.rules.md` without keeping its evidence and its protection. Why: each one was a silent failure.
- Publish to npm from a laptop. Why: releases go through CI.

Ask first before changing a published package's exports or name. Why: consumers break at install time.

## Testing

- Run `bun run lint`, `cargo test --workspace` for compiler changes and the package's own suite for the rest; for UI, verify on the real platform.
- Done means: gates green, generators re-run with their output inspected, and a consumer check when behaviour changes.
- The pre-push hook compiles whole Android apps (`compiler/crates/native/scripts/compile-apps.sh --hook`) when a push reaches an Android build. On this machine every repo's Android compile (this one, Gemies' and Mention's `scripts/check-bloom-against-origin.sh --android`) takes one lock, `.android-build/android-check.lock` (pid inside, a dead holder reaped), and runs in a kept folder (`.android-build/android-check/Bloom-apps`) on one warm Gradle daemon with a fixed Gradle heap (`ANDROID_CHECK_GRADLE_HEAP` 4g) and the Kotlin daemon's arguments from the generated project (its heap and 8 MB stack, one source); a queued push waits, and after `ANDROID_CHECK_LOCK_WAIT` minutes (45) it fails saying who holds the lock. Never skip it with `--no-verify` or kill another agent's daemon. Why: concurrent compiles in one shared Kotlin daemon died with `GC overhead limit exceeded` and blocked every push for an hour.

## PR and commits

- Work lands on `main` through the merge queue, never by a direct push (main's ruleset requires the queue and CI complete): from your worktree, on top of `origin/main`, `bun run ship` (oxy-queue, from @oxy.so/doctor) pushes a short-lived `ship/…` branch (the pre-push hook runs), opens its pull request, prints its number, enqueues it once main's required checks pass and returns once it is queued; `--wait` waits until the queue merged it (and deletes the branch; merged head branches are deleted anyway). A pull request the queue removed is never enqueued again by it. The queue batches pull requests, so ship small and often; when one fails, fix it and ship again. The queue is ALLGREEN with a 60-minute check timeout (ruleset 24486145, since 2026-12-17): a pull request whose group fails leaves at once and the groups behind it are rebuilt without it. Never remove and re-add entries by hand while it is stuck: each move restarts every group behind it. Why: under HEADGREEN a failing first entry (#2224) held the queue for 2 hours, every group behind carrying its failure, until the 90-minute timeout. The mirror updater brings the shared checkout up to it within a minute. Since the first official release (2026-12-10) there is no `bloom` branch: `main` is the line. Why: one line, guarded by the queue, keeps the apps' builds and the published packages on the same tested tree.
- A change adds a changelog fragment, `changes/<topic>.md` ([format](changes/README.md)), and never edits a `CHANGELOG.md` or bumps a version. A release is a pull request to `main` that bumps the versions and compiles the fragments; Release packages publishes it through CI once it is merged ([releasing](docs/releasing.mdx)).
- An app change (Gemies, Mention) that needs a Bloom change still in the queue waits for it at push time: `BLOOM_WAIT_FOR=<pull request> git push` makes the app's `scripts/check-bloom-against-origin.sh` poll until that pull request is merged (`--wait-for`, `BLOOM_WAIT_TIMEOUT` minutes, default 60) and then check against the new `origin/main`. Why: the apps build against Bloom's `main`; pushed before the Bloom change lands, their check (and their CI) fails on names `main` does not have yet.
- A Bloom change never breaks an app's `main`: CI's `apps` job (`scripts/check-apps-against-bloom.sh`, required by `CI complete`) checks Mention, Gemies (its `bloom` branch), Allo and oxy against the pull request and the merge group, and fails when one no longer checks. Each app's other repositories (oxy, Allo, Gemies, Clarity) are read at the commits that app pins (`pins/<Repo>.pin`), never at their heads, so another SDK's change can never hold Bloom's queue (Allo#458 against Mention's main did). A change an app must follow lands in steps: the new API beside the old (the old one deprecated), the apps moved to it, then the old one removed. By hand: `BLOOM=<bloom built from this tree> APPS_FROM=<root> scripts/check-apps-against-bloom.sh`. Why: Bloom#2046 changed the stories viewer's `onReply` to `async -> Bool` and every Mention build, production's Android release included, failed until Mention's own change landed. `bloom check` runs no kotlinc, so the Android job also compiles Mention's Android app against the change (`ANDROID_KOTLIN_APPS=Mention`, `bloom build android --check-only`), and the UI bench of `compile-apps.sh` draws every standard library view (`compiler/crates/native/scripts/StdViews.bloom`; iOS's NativeBench draws it too, reported while iOS work is paused): QRCodeView's dots style (Bloom#2057) passed `bloom check` and broke every Android app with a QR.
- New behaviour lands beside the old: an app sees what it saw until it asks for the new. Every changelog fragment says `existing: unchanged | changed` (does this change what apps already see without them doing anything?), and in a change to `runtime/`, `ui/` or `stdlib/` an `existing: changed` fragment names `opt-in: <the new modifier, parameter or mode>` or, for a change global by design that the owner approved (one send glyph everywhere, pushed screens keeping their tabs), `approved: <who approved it, and why it is global>`, never a faked opt-in; a `Changed` or `Breaking` one says `existing: changed`; `changelog:check` fails otherwise ([format](changes/README.md)). An app's Bloom pin pull request lists every `approved:` change and waits for a person (OxyHQ/oxy `bloom-pin.yml`). Why: Bloom#2066 changed the existing bottom bar's behaviour in place, Mention's web deploy built it and mention.org's mobile bottom bar broke until Bloom#2089.
- Lint and format with Biome ([lint and format](https://github.com/OxyHQ/oxy/blob/main/docs/engineering/lint-and-format.md)).

## Secrets

Bloom needs none to build or test. Never print or commit tokens; CI holds the release credentials.

## Oxy-wide docs

[Standards](https://github.com/OxyHQ/oxy/blob/main/docs/engineering/standards.md), [gate writing](https://github.com/OxyHQ/oxy/blob/main/docs/engineering/gate-writing.md), [agent team](https://github.com/OxyHQ/oxy/blob/main/docs/engineering/agent-team-workflow.md).

## The owner's Mac

- Never install or start emulators, AVDs, Android system images or iOS Simulator runtimes, downloaded automation browsers, or SDKs, toolchains, caches or global tools a task does not need and the owner has not approved. CI is where emulators, simulators and automated browsers run.
- To try an app on a device use the owner's Pixel over wireless adb (`adb devices`; if it is not listed, ask the owner). Test the web in the Pixel's Chrome over the same adb, or ask the owner to look.
- What a task creates (worktrees, dev servers, build dirs, scratch copies, logs) is named, removed when the task ends and reported.

Owner: Oxy platform. Last reviewed 2026-12-10.
