# Contributing to Bloom

Use a worktree on a branch from `main`. Install with `bun install --frozen-lockfile`
and work in the component's existing `src/` owner. Follow [the app conventions](docs/app-conventions.mdx)
and [the verification guide](docs/verification.mdx).

## Before opening a pull request

- Run `bun run lint`, `bun run build`, `bun run typecheck` and `bun run test`.
- Verify a consumer with the supported Expo and React Native setup. Exercise
  visible changes on the platforms affected and keep compatibility at public subpaths.
- Include a [changelog fragment](changes/README.md). Use the merge queue for `main`.

Release packages with the [release process](docs/releasing.mdx). CI publishes
versions after validating the merged commit. Use Git history for the retired
toolchain, as recorded in the [architecture decision](docs/adr/0005-react-and-expo.md).
