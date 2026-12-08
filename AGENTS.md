# Bloom

Bloom is a declarative programming language for apps; **BloomUI** is its declarative UI framework. The compiler (`bloom`, Rust) builds `.bloom` packages for Android (Jetpack Compose) and the web (DOM, no React) today; iOS and OxyOS come later. The compiler and platform runtimes live in `packages/bloom-language-compiler/`; the language runtime and DOM renderer in `packages/bloom-language/`; BloomUI in `packages/bloom-ui/`. Start with [the toolchain guide](docs/bloom-toolchain.mdx) (`bloom.json` and modules by folder, ADR 0012; `Package.bloom` with `Sources/`; `bloom new|check|build|run|test`). `bloom dev web` (hot reload, the error overlay, `Alt+Shift+I` inspector) and `bloom dev android` are in [docs/dev-hot-reload.mdx](docs/dev-hot-reload.mdx).

**Legacy runtime.** The React Native UI kit under `src/` (published as `@oxy.so/bloom`, with `android/`, `ios/` and `templates/`) and the compiler's `react` target are still here: they are the parity oracle the compiler is checked against and the compatibility path for apps with a React host (Mention, Gemies RN). They are still built and published, but new work does not go there; they are removed when those apps leave the `react` target ([plan](docs/react-library-removal-plan-2026-12.md), [what the kit is](docs/legacy-react-runtime.md)). Do not move or delete `src/`: the generators, the compiler and the parity harness read it.

Words: a bar at the top or bottom of a screen is a **toolbar**, never a header or footer ([toolbar naming](docs/toolbar-naming.md)). Bloom is the language, BloomUI its UI framework.

## Commands

The new Bloom (this is where new work goes):

```bash
cd packages/bloom-language-compiler && cargo test --workspace   # the compiler; `bun run test` there is the full gate
cd packages/bloom-language && bun run test:unit                 # the language runtime (`bun run test` adds the parity suite)
cd packages/bloom-language && bun run generate:dom --check      # the generated DOM tables are current
cargo install --locked --path packages/bloom-language-compiler/crates/bloomc --bin bloom   # the `bloom` command
```

The legacy React kit (root package):

```bash
bun install                 # per worktree: node_modules is not shared
bun run build               # bob build to lib/; runs generators, verify:package, task-catalog check
bun run typescript          # tsc plus the consumer typecheck
bun run test                # jest; run one file with: bun run test <path>
bun run lint                # biome check .   (lint:fix / format to apply)
bun run verify:package      # packed exports must match package.json
bun run storybook           # component playground on :6006 (the parity oracle's web side)
```

## Map

- [`AGENTS.rules.md`](AGENTS.rules.md): the complete current Bloom rules and measured hazards, by topic. Read the sections for the area you change.
- [`docs/agent-task-index.mdx`](docs/agent-task-index.mdx): task to guide routing. [`docs/ui-architecture.mdx`](docs/ui-architecture.mdx): read before UI, sizing, layout or consumer work.
- [`docs/app-conventions.mdx`](docs/app-conventions.mdx): the Bloom-first rules every consuming app follows, plus the CSS-token and Expo Router contracts.
- [`docs/verification.mdx`](docs/verification.mdx): Node/Jest, native-resolution and consumer-install hazards. `docs/audits/` is dated evidence, not a current contract.
- The embedded TypeScript API (`packages/bloom-language`, `-compiler`, `-codemod`, `packages/bloom-data`): app code in it starts at [`docs/bloom-language-for-agents.mdx`](docs/bloom-language-for-agents.mdx); the reference (`docs/bloom-language-{nodes,modifiers,tokens}.mdx`) is generated from `packages/bloom-language/spec/language.json`, never edited by hand. Editors read `.bloom` through `packages/tree-sitter-bloom`, whose CI step parses every tracked `.bloom` file: a syntax the compiler gains goes into its `grammar.js` in the same PR.
- Entry points: `src/<family>/` (one folder per component family), `scripts/` (generators and verifiers), `package.json#exports`.

## Conventions

- Extend the existing Bloom component or owner; the consumer owns business data and actions. Why: a workaround in one place forks every other app.
- Keep normal app scale at `md`; size, density and content width are separate decisions. Why: shrinking to `xs` hides inconsistent components.
- Generated files (`package.json#exports`, `#typesVersions`, `design-tokens/tokens.json`, the adoption matrix, the task catalog) are edited only by their generator (`generate:*` scripts). Why: `prebuild` overwrites hand edits.
- Edit in a `.worktrees/<name>` worktree, not the shared checkout; the pre-commit hook in `scripts/git-hooks` blocks shared-checkout commits (`git config core.hooksPath "$PWD/scripts/git-hooks"`). Why: `git add -A` captured other people's work.
- Layout is flow: stacks with `gap`, padding and size; bars are `sticky` in the column and every box measures itself, the same on every host. Never margins, offsets, `position: absolute`, `z-index`, empty spacer boxes, or padding that makes room for another element (toolbar, tabs, banner). Why: each compensation broke another host.
- Verify layout and scroll in a real browser (the Pixel over CDP), not jsdom. Why: jsdom has no layout.
- Cross-cutting Oxy rules (Bloom-first, lint, gates, traps) are linked below; this repo owns [Bloom-first](docs/app-conventions.mdx).

## Boundaries

Never:
- Remove a measured hazard from `AGENTS.rules.md` without keeping its evidence and its protection (test or gate). Why: each one was a silent failure.
- Declare adoption from Jest mocks, source imports or a web capture. Why: they do not prove native behavior or a published package.
- Publish to npm from a laptop. Why: releases go through CI.

Ask first before changing a published subpath, a peer dependency range or the `exports` map. Why: consumers break at install time.

## Testing

- Run `bun run lint`, `bun run typescript` and `bun run test` for source changes; add `bun run build` (it runs `verify:package`) for anything touching exports, packaging or generated files.
- For UI changes, verify on the real platform; read `docs/verification.mdx` first. Compare crashes against main.
- Done means: gates green, generators re-run with their output inspected, and a consumer check when behavior changes.

## PR and commits

- One topic per PR, branched from `main`. Merging a version bump to `main` publishes the package once CI passes on that commit ([npm releases](https://github.com/OxyHQ/oxy/blob/main/docs/npm-releases.md)).
- A change adds a changelog fragment, `changes/<topic>.md` ([format](changes/README.md)), and never edits a `CHANGELOG.md` or bumps a version; the release PR compiles the fragments ([releasing](docs/releasing.mdx)). Why: every PR editing `## Unreleased` made the merge queue's PRs conflict; CI fails a CHANGELOG edit outside a release.
- Lint and format with Biome ([lint and format](https://github.com/OxyHQ/oxy/blob/main/docs/engineering/lint-and-format.md)).

## Secrets

Bloom needs none to build or test. Never print or commit tokens; CI holds the release credentials.

## Oxy-wide docs

[Standards](https://github.com/OxyHQ/oxy/blob/main/docs/engineering/standards.md), [build and runtime traps](https://github.com/OxyHQ/oxy/blob/main/docs/engineering/build-and-runtime-traps.md) (Reanimated web failure modes A to C), [gate writing](https://github.com/OxyHQ/oxy/blob/main/docs/engineering/gate-writing.md), [agent team](https://github.com/OxyHQ/oxy/blob/main/docs/engineering/agent-team-workflow.md).

## The owner's Mac

- Never install or start emulators, AVDs, Android system images or iOS Simulator runtimes, nor downloaded automation browsers (Playwright, Puppeteer, chrome-headless-shell), nor SDKs, toolchains, caches or global tools a task does not need and the owner has not approved. CI is where emulators, simulators and automated browsers run.
- To try an app on a device use the owner's Pixel 10 Pro over wireless adb (`adb devices`; if it is not listed, ask the owner to connect it, never fall back to an emulator). Test the web in the Pixel's Chrome over the same adb (remote debugging) or ask the owner to look. With no device, say what could not be verified.
- What a task creates (worktrees, dev servers, build dirs, scratch copies, logs) is named, removed when the task ends and reported.

Owner: Oxy platform. Last reviewed 2026-12-05.
