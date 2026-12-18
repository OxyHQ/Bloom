#!/usr/bin/env node

/**
 * Fixture tests for `check-test-targets.mjs`: a crate's integration tests are one binary, and a test
 * file no `mod` declares (which would never run) fails, saying where its `mod` line goes.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { check, moduleDeclarations, testTargets } from './check-test-targets.mjs';

const ONE_BINARY =
  '[package]\nname = "bloom_demo"\nautotests = false\n\n[dependencies]\n\n[[test]]\nname = "demo"\npath = "tests/main.rs"\n';

/** A repository with one crate, `compiler/crates/demo`, holding `files` (path under the crate: contents). */
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'check-test-targets-'));
  for (const [path, text] of Object.entries(files)) {
    const full = join(root, 'compiler/crates/demo', path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  return root;
}

function problemsOf(files, pending = new Set()) {
  const root = repo(files);
  try {
    return check(root, pending);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('reads autotests and the [[test]] targets', () => {
  assert.deepEqual(testTargets(ONE_BINARY), {
    autotests: false,
    targets: [{ name: 'demo', path: 'tests/main.rs' }],
  });
  // `autotests` outside [package] is not the package's, and a target's path defaults to tests/<name>.rs.
  assert.deepEqual(testTargets('[package]\nname = "x"\n\n[[test]]\nname = "it"\n'), {
    autotests: true,
    targets: [{ name: 'it', path: 'tests/it.rs' }],
  });
});

test('reads mod lines, their #[path] and visibility, never a comment', () => {
  assert.deepEqual(
    moduleDeclarations(
      'mod a;\npub(crate) mod b;\n// mod c;\n#[path = "x/d.rs"]\n#[cfg(test)]\nmod d;\nmod e {\n}\nfn f() {}\nmod g;\n',
    ),
    [
      { name: 'a', path: null },
      { name: 'b', path: null },
      { name: 'd', path: 'x/d.rs' },
      { name: 'g', path: null },
    ],
  );
});

test('passes when every file is a module of tests/main.rs', () => {
  assert.deepEqual(
    problemsOf({
      'Cargo.toml': ONE_BINARY,
      'tests/main.rs': 'mod common;\nmod dom;\nmod stdlib;\n',
      'tests/dom.rs': 'mod nested;\n#[test]\nfn t() {}\n',
      'tests/dom/nested.rs': '',
      'tests/stdlib.rs': 'use super::common;\n',
      'tests/common/mod.rs': 'mod helpers;\n',
      'tests/common/helpers.rs': '',
      'tests/fixtures/app/Package.bloom': '',
    }),
    [],
  );
});

test('a test file no mod declares fails, naming the line to add', () => {
  const problems = problemsOf({
    'Cargo.toml': ONE_BINARY,
    'tests/main.rs': 'mod dom;\n// mod stdlib;\n',
    'tests/dom.rs': '',
    'tests/stdlib.rs': '#[test]\nfn t() {}\n',
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^compiler\/crates\/demo\/tests\/stdlib\.rs never runs/);
  assert.match(problems[0], /Add `mod stdlib;` to compiler\/crates\/demo\/tests\/main\.rs/);
  assert.match(problems[0], /cargo test -p bloom_demo --test demo stdlib::/);
});

test('a nested file is declared in the module that owns its folder', () => {
  const problems = problemsOf({
    'Cargo.toml': ONE_BINARY,
    'tests/main.rs': 'mod common;\n',
    'tests/common/mod.rs': '',
    'tests/common/helpers.rs': '',
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /Add `mod helpers;` to compiler\/crates\/demo\/tests\/common\/mod\.rs/);
});

test('a crate that leaves autotests on, or names another target, fails', () => {
  const tests = { 'tests/main.rs': '', 'tests/a.rs': '' };
  for (const manifest of [
    '[package]\nname = "bloom_demo"\n',
    '[package]\nname = "bloom_demo"\nautotests = false\n',
    '[package]\nname = "bloom_demo"\nautotests = false\n\n[[test]]\nname = "it"\npath = "tests/it/main.rs"\n',
    `${ONE_BINARY}\n[[test]]\nname = "more"\npath = "tests/a.rs"\n`,
  ]) {
    const problems = problemsOf({ 'Cargo.toml': manifest, ...tests });
    assert.equal(problems.length, 1, manifest);
    assert.match(problems[0], /one \[\[test\]\], `name = "demo"` with `path = "tests\/main\.rs"`/);
  }
});

test('a crate with no integration tests needs nothing', () => {
  assert.deepEqual(
    problemsOf({ 'Cargo.toml': '[package]\nname = "bloom_demo"\n', 'src/lib.rs': '' }),
    [],
  );
});

test('a pending crate keeps its binaries until it is moved, then leaves the list', () => {
  const pending = new Set(['demo']);
  assert.deepEqual(
    problemsOf(
      { 'Cargo.toml': '[package]\nname = "bloom_demo"\n', 'tests/a.rs': '', 'tests/b.rs': '' },
      pending,
    ),
    [],
  );
  const problems = problemsOf(
    { 'Cargo.toml': ONE_BINARY, 'tests/main.rs': 'mod a;\n', 'tests/a.rs': '' },
    pending,
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /remove "demo" from PENDING/);
});
