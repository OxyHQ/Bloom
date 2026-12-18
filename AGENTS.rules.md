# Bloom rules

> Rules and measured hazards of the language, the compiler and its runtimes, by topic. Docs: `docs/`; history: git. Never delete a measured hazard without keeping its evidence and its protection (a test or a gate).

## Releases and changelog

- Merging a version bump to `main` publishes, through Oxy's shared Release packages workflow, once that commit passes CI ([npm releases](https://github.com/OxyHQ/oxy/blob/main/docs/npm-releases.md)). Never publish from a laptop.
- A pull request adds `changes/<topic>.md` (package, bump, section, entry) and never edits a `CHANGELOG.md`; only a release PR does (`bun run changelog:release`). `bun run changelog:check` in CI fails a CHANGELOG edit without its package's version bump and an unreadable fragment ([releasing](docs/releasing.mdx)).

## The compiler

- The web is the DOM renderer only: a view is a function called once over signals. A TS component or a TS hook in a view is B0961 (Bloom has no React); what the DOM runtime does not draw yet is B0960. Nothing falls back silently.
- Every node of the spec is drawn on the web, Android and iOS: `scripts/check-node-coverage.mjs` (in `bun run validate:repo`) holds the spec to the DOM's and Kotlin's `NODES`, the SwiftUI runtime's types and BloomUI's public views, and fails on a node a platform lacks unless `scripts/node-coverage-allowlist.json` names it with its owner; the list only shrinks. A node no one ports leaves the spec. Why: 311 of 432 constructors were drawn on no platform or not all, and apps found each at port time (B0960).
- Every modifier of the spec is drawn on each of its nodes on the web, Android and iOS: `scripts/check-modifier-coverage.mjs --measure` (CI's language job, which builds the compiler) compiles a call of each on each constructor for the three platforms (`scripts/probe-modifier-coverage.mjs`), holds the Kotlin and Swift it writes to the runtimes (a parameter never read, a method missing or `{ self }`) and runs the DOM's in jsdom (a handler `() => {}`), and fails on a pair a platform does not draw unless `scripts/modifier-coverage-allowlist.json` names it with its owner; an entry drawn now fails too, so the list only shrinks. The measure is never committed (a merge elsewhere never makes it stale); `bun run validate:repo` holds the allowlist to the spec. A modifier means something everywhere unless the spec's `modifierPlatforms` names fewer platforms (a document's head is the web's). Why: `Chip(…).hue(…)` was declared, checked and compiled everywhere and drawn nowhere; 459 pairs were missing a platform.
- `bloom build web --renderer dom` and `bloom build android --target native` are still accepted for scripts that pass them; they name the one renderer and the one build there are.
- The runtimes are embedded: `compiler/crates/lang/build.rs` embeds every module of `runtime/web/src` (a module added there needs no list), `compiler/crates/native` embeds `runtime/android` (by list, `src/android.rs`) and `runtime/ios` (walked by `build.rs`), and the fonts come from `runtime/assets/fonts`.
- The compiler's Rust tables from `compiler/spec/language.json` (`generate-spec.mjs`, `generate-token-params.mjs`, and `generate-swift-tokens.mjs`'s token names and node table) are written into OUT_DIR by the crates' build scripts (`compiler/scripts/generated-tables.rs`, Node or Bun on PATH) and never committed. Why: committed, every pull request that touched the spec conflicted with every other one in them.
- Generated tables are edited only by their generator, and each has a `--check`: `generate-swift-tokens.mjs` (BloomUI's Swift tokens), `runtime/web` `bun run generate:dom` (the DOM's tokens and stylesheet), `runtime/web/scripts/avatars/bake.ts` (the avatar frames, `agent_avatars_fresh`).
- A crate's integration tests are one binary: `tests/main.rs` (`autotests = false` and one `[[test]]` in its `Cargo.toml`), every other file in `tests/` a `mod` of it. A new test file is a `mod` line there, in alphabetical order; `scripts/check-test-targets.mjs` (in `validate:repo` and the pre-push) fails a file no `mod` declares, which would never run. One file's tests: `cargo test -p bloom_lang --test lang stdlib::`. The files share one process, so a test writes under `bloom_test_dir::run_dir(…)` joined with a name only its file uses, and never counts or sets something process-wide (an env var, the current directory, a global counter). Why: one binary per file, each linking the compiler (about 115 MB), made a worktree's target directory 33 GB, 28 of them about 1,000 test executables; ten worktrees filled the 1 TB disk, and linking them was most of a pre-push's Rust time.

## Avatars

- One character model; SVG only ships. The presets' BAV frames are baked by `runtime/web/scripts/avatars/bake.ts` with the runtime's own engine (`runtime/web/src/agent-avatar-engine`) over `runtime/assets/avatar-vectors`; `agent_avatars_fresh` and `agent-avatar-engine.test.ts` hold them byte-identical. **The catalog retarget's eye pivot uses its own frame, never the parent's** (the carrier is the eye's turn; the six-lobed body rolls 180° under still eyes; heart eyes ride the body). [docs/avatars-2026-12.md](docs/avatars-2026-12.md) §9. A character built from parts or in a mood is drawn live on both: Kotlin's engine (`AvatarCatalog.kt`, `AvatarCompose.kt`, `AvatarFrame.kt`) is a port of `agent-avatar-engine`, so a change to the composer or the frame lands in both, and `AvatarLiveTest` holds Kotlin's frames identical to `live-reference.ts`'s (§11).

## Layout

- Layout is flow: stacks with `gap`, padding and size; bars are `sticky` in the column and every box measures itself, the same on every host. Never margins, offsets, `position: absolute`, `z-index`, empty spacer boxes, or padding that makes room for another element (a toolbar, tabs, a banner): each compensation broke another host.
- Verify layout and scroll in a real browser (the Pixel over CDP), not jsdom: jsdom has no layout.

## Local rules

- Shared-checkout commits are blocked for agents: `scripts/git-hooks/pre-commit` (`git config core.hooksPath "$PWD/scripts/git-hooks"`) refuses a Claude Code commit in the shared checkout, so `git add -A` never captures someone else's work. Work in `.worktrees/<name>`; the lead commits with `BLOOM_SHARED_COMMIT=1`. It compares the absolute git dir and common dir: from a subdirectory git gives one relative and one absolute path, which falsely looks like a worktree.
- `node_modules` is per worktree: a devDependency installed elsewhere broke the shared checkout with `Cannot find module`. Run `bun install` in each worktree.
- Never name an external design source, author, file path or constant name: describe what it is and keep every measured number.
