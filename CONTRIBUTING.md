# Contributing to Bloom

Bloom is a declarative programming language for apps and BloomUI is its UI framework (Android and web
today, iOS and OxyOS later). Read [`AGENTS.md`](AGENTS.md) first: it has the commands, the map of the
repository and the boundaries. This file is the short version for a pull request.

## Before you open a pull request

1. Work in a worktree under `.worktrees/<name>`, not the shared checkout. The pre-commit hook in
   `scripts/git-hooks` blocks commits there (`git config core.hooksPath "$PWD/scripts/git-hooks"`).
2. Run the checks of what you touched:
   - the compiler: `cargo test --workspace` at the root (the full gate is `bun run test` in `compiler/`;
     Rust lint is `bun run lint:rust` there). The dev profile is optimized (`Cargo.toml`), so the `bloom` of
     `cargo build -p bloomc --bin bloom` is the one to run apps with;
   - the web runtime: `cd runtime/web && bun run test`, and `bun run generate:dom --check` when you touch
     the DOM renderer or tokens;
   - everything: `bun run check` at the root (what CI runs: `bun run lint`, `bun run typecheck`,
     `bun run test` and the repository's guards); `bun run format` writes the formatting.
3. Generated files are edited only by their generator. Re-run it and read its diff.
4. Add a changelog fragment, `changes/<topic>.md` ([format](changes/README.md)). Never edit a
   `CHANGELOG.md` and never bump a version: the release PR compiles the fragments, and merging a
   version bump to `main` publishes the package once CI passes on that commit.
5. One topic per pull request, branched from `main` and shipped with `bun run ship` (oxy-queue from @oxy.so/doctor) (it pushes a branch, opens the
   pull request and enqueues it; `--wait` waits for the merge). Lint and format with Biome.

## Verifying behaviour

A test or a web capture does not prove native behaviour. For anything the compiler draws, run the
Android or web build of an example package (for example `examples/Demo`) and look at the result.

Org-wide [contributing notes](https://github.com/OxyHQ/.github/blob/main/CONTRIBUTING.md) apply too.
