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
| `ui/` | BloomUI's shared `.bloom` components (AppShell, Deck, Sidebar, SettingsDialog…) |
| `examples/` | example packages (`Demo` is the `bloom new` shape) |
| `tools/` | the codemod, the VS Code extension and the grammars (tree-sitter, TextMate, highlight.js, Prism) |
| `docs/` | the language's docs and decisions ([`docs/adr`](docs/adr)) |

## Commands

```bash
bun install                                         # per worktree
cargo test --workspace                              # the compiler (the Cargo workspace is the root)
cargo install --locked --path compiler/crates/bloomc --bin bloom   # the `bloom` command
cd compiler && bun run test                         # the compiler's full gate (needs `bun run build:addon`)
cd runtime/web && bun run test                      # the DOM runtime
cd runtime/web && bun run generate:dom --check      # its generated tables are current
bun run lint                                        # Biome
scripts/ship.sh --wait                              # ship this worktree's commits to main through the merge queue
```

## Map

- [`AGENTS.rules.md`](AGENTS.rules.md): the rules and measured hazards, by topic. Read the sections for the area you change.
- [`docs/index.mdx`](docs/index.mdx): the docs. The `.bloom` language: [guide](docs/bloom-language-guide.mdx), [spec](docs/bloom-lang-spec.mdx), [standard library](docs/bloom-stdlib.mdx) (generated from `stdlib/Bloom`).
- Editors read `.bloom` through `tools/tree-sitter-bloom`, whose CI step parses every tracked `.bloom` file: a syntax the compiler gains goes into its `grammar.js` in the same PR.

## Conventions

- Extend the existing Bloom component or owner; the consumer owns business data and actions. Why: a workaround in one place forks every other app.
- Generated files are edited only by their generator (each has a `--check`). Why: the next run overwrites a hand edit.
- Edit in a `.worktrees/<name>` worktree, not the shared checkout; the pre-commit hook in `scripts/git-hooks` blocks shared-checkout commits. Why: `git add -A` captured other people's work.
- The shared checkout (on `main`) only fast-forwards to `origin/main`, plus the hunks someone is still working on: after your change merged (`scripts/ship.sh --wait`), run `scripts/sync-shared-checkout.sh` there (it backs up the diff, fetches, drops local commits already upstream and replays the rest, merges each edited file's hunks onto the new HEAD, takes upstream's version of every other file, regenerates the DOM's generated modules and ends with `scripts/check-stale-worktree.mjs`, which fails on a hunk that puts back what a recent `origin/bloom` commit replaced). Rebuild the shared dev binary only from a tree that passes it. Why: the dev servers' binary is built from that tree, and stale copies left by agents who pushed from their worktrees silently undid committed fixes (`nodes.css` lost the Accordion rules and the `--bloom-font-*` names, `emit/dom.rs` lost Deferred). Never `git stash` there: the stash stack is everyone's.
- The shared dev binary and the owner's dev servers (Mention on 4350, Gemies on 4317) are rebuilt and restarted only with `scripts/rebuild-shared-binary.sh` (`--no-restart` builds only): under a machine-wide lock (`.android-build/shared-binary.lock`) it syncs the shared checkout and runs `scripts/check-stale-worktree.mjs`, refuses to downgrade (the stamp's commit not in HEAD), builds from that checkout into `.android-build/bloom-toolchain/dev-dots-target`, writes `debug/bloom.stamp` (commit, time) beside the binary and restarts exactly one server per port. Never start `bloom dev web` on 4350 or 4317 by hand or from another binary. Why: agents restarted them with old binaries, and one built from an outdated tree served an old `floating.ts`.
- Layout is flow (stacks, `gap`, padding, sticky bars); never margins, offsets, `position: absolute`, `z-index` or spacer boxes. Verify layout in a real browser (the Pixel over CDP), not jsdom.

## Boundaries

Never:
- Remove a measured hazard from `AGENTS.rules.md` without keeping its evidence and its protection. Why: each one was a silent failure.
- Publish to npm from a laptop. Why: releases go through CI.

Ask first before changing a published package's exports or name. Why: consumers break at install time.

## Testing

- Run `bun run lint`, `cargo test --workspace` for compiler changes and the package's own suite for the rest; for UI, verify on the real platform.
- Done means: gates green, generators re-run with their output inspected, and a consumer check when behaviour changes.
- The pre-push hook compiles whole Android apps (`compiler/crates/native/scripts/compile-apps.sh --hook`) when a push reaches an Android build. On this machine every repo's Android compile (this one, Gemies' and Mention's `scripts/check-bloom-against-origin.sh --android`) takes one lock, `.android-build/android-check.lock` (pid inside, a dead holder reaped), and runs in a kept folder (`.android-build/android-check/Bloom-apps`) on one warm Gradle daemon with a fixed heap (`ANDROID_CHECK_GRADLE_HEAP` 4g, `ANDROID_CHECK_KOTLIN_HEAP` 6g); a queued push waits, and after `ANDROID_CHECK_LOCK_WAIT` minutes (45) it fails saying who holds the lock. Never skip it with `--no-verify` or kill another agent's daemon. Why: concurrent compiles in one shared Kotlin daemon died with `GC overhead limit exceeded` and blocked every push for an hour.

## PR and commits

- Work lands on `main` through the merge queue, never by a direct push (main's ruleset requires the queue and CI complete): from your worktree, on top of `origin/main`, `scripts/ship.sh` pushes a short-lived `ship/…` branch (the pre-push hook runs), opens its pull request with auto-merge on and prints its number; `--wait` waits until the queue merged it (and deletes the branch; merged head branches are deleted anyway). The queue batches pull requests, so ship small and often; when one fails, fix it and ship again. After it merged, run `scripts/sync-shared-checkout.sh` in the shared checkout. Since the first official release (2026-12-10) there is no `bloom` branch: `main` is the line. Why: one line, guarded by the queue, keeps the apps' builds and the published packages on the same tested tree.
- A change adds a changelog fragment, `changes/<topic>.md` ([format](changes/README.md)), and never edits a `CHANGELOG.md` or bumps a version. A release is a pull request to `main` that bumps the versions and compiles the fragments; Release packages publishes it through CI once it is merged ([releasing](docs/releasing.mdx)).
- An app change (Gemies, Mention) that needs a Bloom change still in the queue waits for it at push time: `BLOOM_WAIT_FOR=<pull request> git push` makes the app's `scripts/check-bloom-against-origin.sh` poll until that pull request is merged (`--wait-for`, `BLOOM_WAIT_TIMEOUT` minutes, default 60) and then check against the new `origin/main`. Why: the apps build against Bloom's `main`; pushed before the Bloom change lands, their check (and their CI) fails on names `main` does not have yet.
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
