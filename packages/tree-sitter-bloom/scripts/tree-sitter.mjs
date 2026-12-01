// Runs the tree-sitter CLI with this script's arguments: `TREE_SITTER` when it is set (CI sets
// it to the verified, cached binary of the same release), else npx's tree-sitter-cli@0.27.2,
// whose install script downloads that binary from GitHub on every run.
//
// Usage: node scripts/tree-sitter.mjs generate | test | ...

import { spawnSync } from 'node:child_process';

const [command, ...prefix] = process.env.TREE_SITTER
  ? [process.env.TREE_SITTER]
  : ['npx', '--yes', 'tree-sitter-cli@0.27.2'];

const result = spawnSync(command, [...prefix, ...process.argv.slice(2)], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
