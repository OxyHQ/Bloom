# Merge of `origin/main` into `claude/toolbar-rename` (2026-12-04)

`origin/main` (`ce354145`) was merged into the toolbar rename branch (`d25dd841`; a safety branch
`backup/before-origin-main-merge` points at that commit). This note records what was decided in each
conflict that was not trivial, so the next merge does not repeat the reasoning.

## How the merge base was chosen

`git merge-base` answered `50f5f46f`, which gave 146 conflicts. Most of them were not real: PR #1684
(`dc1caf01`, "Integrate shared conversation surfaces…") is a *squash* of the Codex line that this
branch carries as 99 separate commits. Git cannot see that, so every file both lines had added
(the Swift backend, the DOM text field, the lens move to `android/lens-expo`, …) was an add/add
conflict with no base.

The last commit of that line that is in this branch's history is `45e837d6`. Merging with it as
the base (`git merge-tree --write-tree --merge-base=45e837d6 HEAD origin/main`) leaves 32 conflicts,
all of them real. The result was written into the index and `MERGE_HEAD` set to `origin/main`, so the
commit is an ordinary two-parent merge. The commits at the tail of #1684 that this branch never had
(it was merged with `main` once more upstream) arrive from `origin/main` as they are.

## Families

### Generated files (not resolved by hand)

`packages/bloom-language/spec/language.json` was resolved first (the source), then regenerated:

| File | How |
| --- | --- |
| `crates/compiler/src/spec.generated.rs`, `token_params.generated.rs`, `src/generated/*`, `src/__tests__/node-tokens.types.generated.test.ts`, `docs/bloom-language-{modifiers,nodes,tokens}.mdx` | `bun run generate` of `packages/bloom-language` (`generate-signatures`, `generate-entries`, `generate`, `generate-type-checks`, `generate-reference`, `generate-graphemes`; run with `node`) |
| `crates/lang/src/swift_tokens.generated.rs`, `crates/native/src/swift/nodes.generated.rs`, `crates/native/runtime/ios/Sources/BloomUI/Generated/Tokens.generated.swift` | `node packages/bloom-language-compiler/scripts/generate-swift-tokens.mjs` |
| `package.json#exports` | `node scripts/generate-platform-exports.mjs` (no change) |
| theme CSS, tokens, adoption matrix, public parts, default token vars, accent hues | the `generate-*` scripts of the root `package.json` (no change) |
| `crates/native/tests/golden/*.kt`, `crates/lang/tests/fixtures/emit/*.snap` | `BLESS=1` / `BLOOM_BLESS=1`; the diff is only the toolbar names (`ScreenChrome(topToolbar =`, `.bottomToolbar(`) |
| `crates/*/tests/**/.bloom/std/**` (tracked copies of the standard library) | rewritten by the test runs |

`bun.lock`: the only conflict was the compiler workspace's `version` (`1.22.0` against `1.23.0`).
`origin/main` released `1.23.0` (#1634), so `package.json` and the lock take `1.23.0`; the lock was not
regenerated because `bun install` is not run in this environment. It has to be re-checked with
`bun install --frozen-lockfile` where the network is available.

`Cargo.lock`: the one conflict was the list of `bloomc`'s dependencies (`bloom_native` from this branch,
`getrandom` from `origin/main`); the union is what `cargo build --locked --offline` accepts.

### The toolbar names applied over `origin/main`'s new content

`origin/main` added a folded footer to the sidebar and a footer to the shell's panels (#1304). Under the
names of `toolbar-naming.md` they are:

* `.footer { collapsed in … }` of `Sidebar` → `.bottomToolbar { collapsed in … }`; the value modifier
  `collapsedFooter` → `collapsedBottomToolbar`; the type `SidebarFooter` → `SidebarBottomToolbar`.
* `.footer { … }` of `Panel` → `.bottomToolbar { … }` (Bloom's panel `bottomBar`).
* `language.json` (`params`, `Panel` modifiers), `check/call.rs` and `emit.rs` (the closure of one
  `Bool`), `chrome/sidebar-host.tsx`, `router/shell-panels.ts`, `router.web.test.tsx`, the emit fixtures and
  the three change notes follow.

After the merge, `git grep` for `PageHeader`, `PageFooter`, `HeaderActions`, `AppShellHeader`,
`GlassHeader`, `HeaderDock`, `ScreenFooter`, `SidebarFooter`, `headerPlacement`, `initialHeaderHeight`,
`initialFooterHeight`, `HeaderIconButton`, `bloomHeader` and the other old names finds nothing outside
`toolbar-naming.md`, changelogs, audits and the codemod (which names them on purpose).

### Both lines kept

* The lens move: `packages/bloom-lens/**` → `android/lens-engine` + `android/lens-expo` +
  `expo-module.config.json` is what both sides did; no conflict remained once the base was right.
  `android/screen-backdrop`, `ReadingEdges` and `DrawerBackView` (this branch) are untouched.
* `AppLayout { content }`, `bloom build android|ios` standalone, BloomGO's bundle and dev server
  (then called Atrium; renamed on 2026-12-06) (`origin/main`): `bloomc/src/lib.rs` takes `origin/main`'s `run go` branch inside this branch's
  `run_package`.
* `crates/bloomc/src/android/mod.rs`: `origin/main` refactored the keystore into `provision_key` (a
  locked, owner-only password file); the release key (`release_key`) and the debug key both use it. The
  store-release certificate message is `origin/main`'s (`signing certificate does not match …`),
  which its test asserts.
* `crates/bloomc/tests/standalone_projects.rs`: this branch's HTTP externs assertions are kept (they test
  `2a9d42be`); the certificate message is `origin/main`'s.
* `native/src/swift/project.rs`: the app target's direct `BloomRuntime` products are `origin/main`'s (the
  tail of #1684 added them; the test `swift_connection_host` asserts them); `app_swift` keeps this
  branch's `.bloomSheetHost()` / `.bloomKeyboardOverlayHost()`.
* `src/surface/native-lens-paint*.tsx`, `src/app-shell/NativeRevealContent.native.tsx`: `origin/main`
  extracted them (#1690, web never reaches the Android lens); this branch's versions add the sibling lens
  target and the memory-pressure lifetime, and win. The web twin (`native-lens-paint.tsx`) takes the
  native props type.

### Kotlin runtime (semantic merges)

* `Controls.kt` `TextEditor`: this branch's editor (rows, auto-resize, accessibility) with `origin/main`'s
  whole-pixel type (`wholePx`) applied to the text and to the placeholder.
* the `Icons` Kotlin file: `"add"` (this branch) and `"alert" to alertFill` (`origin/main`).
* `Inputs.kt`: `origin/main` turned `TextField` into a thin call to `FieldInput` (shared with `Search`
  drawn as React Native's pill). `bare` (the plate search in a bottom toolbar) moved into `FieldInput`.
  There were two `Search` composables; they are now one: the pill field (`FieldInput`, `search = true`)
  by default, and this branch's toolbar behaviour (`collapsible`, `presented`, the plate in a bottom
  toolbar or a button group, the system's "Search" as the default name) kept. The emitter therefore no
  longer reports `.collapsible` and `.presented` as unsupported (`tokens`, `trigger`, `trailing`,
  `inputRef` and `onSelectionChange` still are).
* `Views.kt` `Button`: `wholePx` label, `decoration`, and `iconOnly` with the icon button's glyph size;
  the padding stays on the clipped inner box, as the spinner is, with `square` (`iconOnly` or a circle)
  deciding it.
* `kotlin.rs`: `.label` is the node's own parameter for `FAB` as well (its runtime takes `label`), and a
  `ListItem` not declared by the app is the runtime's.

### Tests adjusted to the merged emitter

`emit.rs` (a Button of content is `label = "Search", onPress = …`, `ScreenChrome(topToolbar = null)`),
`search_unsupported.rs` (a collapsible search is drawn), `text_whole_px.rs` (the editor's style).

### The codemod's parity corpus after the merge

The four tests that failed with the merge (`still detects a changed scroll handler`, `handle geometry`,
`material accessibility`, `header label`) compared Bloom 22's tree with the one the current owners draw,
through `parity/support/native-owner-changes.ts`, which lists each accepted difference as the exact old and
new host shape (there is no script that records it: the file is the record). The merge left the new
shapes out, and the whole native parity (217 tests; 27 failed before) passes with them:

* the toolbar's scrim is `EdgeScrim`, an SVG ramp in a box of the chrome plus the tail of its fade (104
  where Bloom 22's CSS gradient was 86.8, hidden at rest);
* the title row measures itself (`onLayout`) and hugs a plain text title (`alignSelf: 'flex-start'`);
* the Screen's content is the `BlurTargetView` the toolbar's backdrop samples;
* an Android modal backdrop is the tint expo-blur draws (`rgba(25, 25, 25, 140/255)`), no longer a
  `BlurView`.

On the web, `data-bloom-reading-content`, `data-bloom-reading-screen` and `data-bloom-reading-slot` of the
Screen are listed in `bloom-23-changes.ts`. What remains open in `parity web` (8 tests of the Settings and
Thread routes, and the "meets each listed Bloom 23 change" count that follows from them) is the toolbar's
own DOM: Bloom 22 drew `data-bloom-page-header*` attributes and an SVG gradient scrim that the toolbar
draws as a progressive backdrop under `data-bloom-top-toolbar*`; it needs its own shapes in the file.

`bun run corpus` does not reproduce the committed `parity/corpus`: the sample app still imports
`PageHeader` from `@oxy.so/bloom/page-header` and the codemod, since the rename (`baa0be3b`), maps only
`TopToolbar` and `Screen topToolbar=`, while the corpus was edited by hand to the new names. The codemod
should accept the Bloom 22 names it migrates from (`page-header#PageHeader`, `header=`) and the corpus
should name them for the Bloom 22 side only; until then the corpus is not regenerated.
