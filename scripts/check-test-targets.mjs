#!/usr/bin/env node

/**
 * Each compiler crate's integration tests are ONE test binary: `tests/main.rs`, declared in its
 * `Cargo.toml` as the only `[[test]]`, with `autotests = false`, and every other file in `tests/`
 * a module of it (`mod stdlib;` in `tests/main.rs` is `tests/stdlib.rs`).
 *
 * Why: with Cargo's default every `tests/*.rs` is a binary of its own that links the whole compiler
 * statically. `bloom_lang` alone had 130 of them at about 115 MB each; a worktree's target directory
 * held about 1,000 test executables (28 of its 33 GB), ten worktrees filled the 1 TB disk, and linking
 * them was most of a pre-push's Rust time.
 *
 * With `autotests = false` a `tests/*.rs` that no `mod` declares is compiled by nobody and its tests
 * never run, silently. This check fails then, naming the line that adds it. It also fails when a crate
 * with integration tests leaves `autotests` on (each file would be a binary again), except the crates
 * still listed in `PENDING`, which are moved one pull request at a time.
 *
 * Usage: node scripts/check-test-targets.mjs [repo root]
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Where the crates are, under the repository root. */
export const CRATES = 'compiler/crates';

/**
 * The crates whose `tests/*.rs` are still one binary each, until their own pull request merges them.
 * The list only shrinks: a crate on it that already has `autotests = false` fails, so it is removed.
 */
export const PENDING = new Set(['bloomc', 'fmt', 'ir', 'migrate', 'native', 'test_dir']);

/** `autotests = false`, and the `name` and `path` of each `[[test]]` (its path's default is `tests/<name>.rs`). */
export function testTargets(manifest) {
  const sections = manifest.split(/^(?=\s*\[)/m);
  const pkg = sections.find((s) => /^\s*\[package\]/.test(s)) ?? '';
  const autotests = !/^\s*autotests\s*=\s*false\b/m.test(pkg);
  const targets = sections
    .filter((s) => /^\s*\[\[test\]\]/.test(s))
    .map((s) => {
      const name = /^\s*name\s*=\s*"([^"]+)"/m.exec(s)?.[1] ?? null;
      const path = /^\s*path\s*=\s*"([^"]+)"/m.exec(s)?.[1] ?? (name ? `tests/${name}.rs` : null);
      return { name, path };
    });
  return { autotests, targets };
}

/** The `mod name;` lines of a Rust source, with the file a `#[path = "…"]` before one names. */
export function moduleDeclarations(source) {
  const out = [];
  let path = null;
  for (const line of source.split('\n')) {
    const attr = /^\s*#\[path\s*=\s*"([^"]+)"\]/.exec(line);
    if (attr) {
      path = attr[1];
      continue;
    }
    const decl = /^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(?:r#)?([A-Za-z_][A-Za-z0-9_]*)\s*;/.exec(
      line,
    );
    if (decl) out.push({ name: decl[1], path });
    if (!/^\s*(#\[|\/\/)/.test(line)) path = null;
  }
  return out;
}

/** The files a module tree rooted at `root` reaches through its `mod` declarations (Rust's rules for where each is). */
export function reachable(
  root,
  { read = (f) => readFileSync(f, 'utf8'), exists = existsSync } = {},
) {
  const seen = new Set();
  const visit = (file, isRoot) => {
    if (seen.has(file) || !exists(file)) return;
    seen.add(file);
    // A crate root or a `mod.rs` keeps its modules beside it; `foo.rs` keeps them in `foo/`.
    const own = isRoot || basename(file) === 'mod.rs';
    const base = own ? dirname(file) : join(dirname(file), basename(file, '.rs'));
    for (const { name, path } of moduleDeclarations(read(file))) {
      if (path) {
        visit(join(dirname(file), path), false);
        continue;
      }
      const flat = join(base, `${name}.rs`);
      visit(exists(flat) ? flat : join(base, name, 'mod.rs'), false);
    }
  };
  visit(root, true);
  return seen;
}

function rustFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) rustFiles(path, out);
    else if (entry.name.endsWith('.rs')) out.push(path);
  }
  return out;
}

/** Where a file is declared: `mod <name>;` in the module that owns its folder. */
function declarationFor(file, tests, main) {
  const name = basename(file) === 'mod.rs' ? basename(dirname(file)) : basename(file, '.rs');
  const folder = basename(file) === 'mod.rs' ? dirname(dirname(file)) : dirname(file);
  if (folder === tests) return { line: `mod ${name};`, owner: main };
  const parent = `${folder}.rs`;
  return { line: `mod ${name};`, owner: existsSync(parent) ? parent : join(folder, 'mod.rs') };
}

/** What is wrong with the test targets of the crate in `dir`, one message each. */
export function problems(root, dir, pending = PENDING) {
  const crate = join(root, CRATES, dir);
  const tests = join(crate, 'tests');
  if (!existsSync(join(crate, 'Cargo.toml')) || !existsSync(tests)) return [];
  const files = rustFiles(tests);
  if (files.length === 0) return [];
  const rel = (f) => relative(root, f);
  const manifest = readFileSync(join(crate, 'Cargo.toml'), 'utf8');
  const { autotests, targets } = testTargets(manifest);
  const name = /^\s*name\s*=\s*"([^"]+)"/m.exec(manifest)?.[1] ?? dir;
  if (pending.has(dir)) {
    return autotests
      ? []
      : [
          `${rel(join(crate, 'Cargo.toml'))} has autotests = false: remove "${dir}" from PENDING in scripts/check-test-targets.mjs.`,
        ];
  }
  const main = join(tests, 'main.rs');
  const [target] = targets;
  if (
    autotests ||
    targets.length !== 1 ||
    target.name !== dir ||
    !target.path ||
    resolve(crate, target.path) !== main
  ) {
    return [
      `${rel(join(crate, 'Cargo.toml'))}: ${name}'s integration tests are one binary. Its [package] needs \`autotests = false\` and ` +
        `one [[test]], \`name = "${dir}"\` with \`path = "tests/main.rs"\`, whose \`mod\` lines declare every other file in tests/.`,
    ];
  }
  const reached = reachable(main);
  return files
    .filter((f) => !reached.has(f))
    .sort()
    .map((f) => {
      const { line, owner } = declarationFor(f, tests, main);
      return (
        `${rel(f)} never runs: ${name}'s integration tests are one binary (${rel(main)}; autotests = false), and no \`mod\` ` +
        `declares this file. Add \`${line}\` to ${rel(owner)}, in alphabetical order. ` +
        `Run its tests with \`cargo test -p ${name} --test ${dir} ${basename(f, '.rs') === 'mod' ? basename(dirname(f)) : basename(f, '.rs')}::\`.`
      );
    });
}

/** Every crate's problems. */
export function check(root, pending = PENDING) {
  const dirs = readdirSync(join(root, CRATES), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  return dirs.flatMap((dir) => problems(root, dir, pending));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? '.');
  const found = check(root);
  if (found.length > 0) {
    console.error(
      `check-test-targets: ${found.length} problem(s):\n${found.map((p) => `  - ${p}`).join('\n')}`,
    );
    process.exit(1);
  }
  console.log(
    "check-test-targets: every integration test file is part of its crate's one test binary.",
  );
}
