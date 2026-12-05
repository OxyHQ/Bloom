# Contributing to Bloom

Bloom is a declarative programming language for apps and BloomUI is its UI framework (Android and web
today, iOS and OxyOS later). Read [`AGENTS.md`](AGENTS.md) first: it has the commands, the map of the
repository and the boundaries. This file is the short version for a pull request.

## Where a change goes

- **New work** goes in the language, the compiler and BloomUI: `packages/bloom-language-compiler`,
  `packages/bloom-language`, `packages/bloom-ui`, `packages/bloom-theme-engine`.
- **The legacy React runtime** (`src/`, `android/`, `ios/`, `templates/`, the compiler's `react`
  target) takes fixes that Mention, Gemies RN or the parity oracle need, and nothing new. See
  [the removal plan](docs/react-library-removal-plan-2026-12.md).
- A bar at the top or bottom of a screen is a **toolbar**, never a header or a footer
  ([toolbar naming](docs/toolbar-naming.md)).

## Before you open a pull request

1. Work in a worktree under `.worktrees/<name>`, not the shared checkout. The pre-commit hook in
   `scripts/git-hooks` blocks commits there (`git config core.hooksPath "$PWD/scripts/git-hooks"`).
2. Run the checks of what you touched:
   - the compiler: `cd packages/bloom-language-compiler && cargo test --workspace` (the full gate is
     `bun run test` there; Rust lint is `bun run lint:rust`);
   - the language runtime: `cd packages/bloom-language && bun run test:unit`, and `bun run generate:dom --check`
     when you touch the DOM renderer or tokens;
   - the legacy kit: `bun run lint`, `bun run typescript` and `bun run test` at the root, plus
     `bun run build` when you touch exports, packaging or generated files.
3. Generated files are edited only by their generator (`generate:*`). Re-run it and read its diff.
4. Add a changelog fragment, `changes/<topic>.md` ([format](changes/README.md)). Never edit a
   `CHANGELOG.md` and never bump a version: the release PR compiles the fragments, and merging a
   version bump to `main` publishes the package once CI passes on that commit.
5. One topic per pull request, branched from `main`. Lint and format with Biome.

## Verifying behaviour

Jest mocks, a source import or a web capture do not prove native behaviour. For anything the
compiler draws, run the Android or web build of an example package (for example
`packages/bloom-language-compiler/examples/Demo`) and look at the result; see
[`docs/verification.mdx`](docs/verification.mdx).

Org-wide [contributing notes](https://github.com/OxyHQ/.github/blob/main/CONTRIBUTING.md) apply too.
