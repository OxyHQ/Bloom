/**
 * `--out-dir <dir>` of a generator whose Rust tables a crate's build script writes into Cargo's OUT_DIR at build time
 * (`generate-spec.mjs`, `generate-token-params.mjs`, `generate-swift-tokens.mjs`, run by `scripts/generated-tables.rs`).
 * Those tables are never committed: committed, every pull request that touched the spec conflicted with every other one.
 */
export function outDirOf(script, buildScript) {
  const at = process.argv.indexOf('--out-dir');
  const dir = at >= 0 ? process.argv[at + 1] : undefined;
  if (!dir) {
    console.error(
      `usage: node scripts/${script} --out-dir <dir>   (${buildScript} runs it into OUT_DIR at build time)`,
    );
    process.exit(2);
  }
  return dir;
}
