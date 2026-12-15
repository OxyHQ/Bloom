// node --test test/cli.test.cjs: `bloomc` and `bloom-lang-check` from npm, the
// shims over the bloomc binary (the checkout's build: `bun run build:addon`).
// BLOOMC_WASM names a WASI build (scripts/build-cli.sh wasm32-wasip1) to run
// the same through Node's WASI; CI's install job runs the packed one.
'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const BLOOMC = path.join(ROOT, 'js', 'bloomc.js');
const CHECK = path.join(ROOT, 'js', 'check.js');
const TSC_PROJECT = path.join(ROOT, 'crates', 'bloomc', 'tests', 'tsc-project');
const BLOOM = path.join(__dirname, 'bloom');

const node = (script, args, cwd = ROOT) =>
  spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });

test('npx bloomc runs the checkout’s bloomc with its arguments and exit code', () => {
  const { locate } = require('../js/bloomc');
  assert.deepEqual(locate(), {
    kind: 'native',
    file: path.join(ROOT, process.platform === 'win32' ? 'bloomc.exe' : 'bloomc'),
  });
  const version = node(BLOOMC, ['--version']);
  assert.equal(version.status, 0, version.stderr);
  assert.equal(version.stdout.trim(), `bloom ${require('../package.json').version}`);
  const help = node(BLOOMC, ['--help']);
  assert.equal(help.status, 0, help.stderr);
  // `bloom` is the CLI (ADR 0002); `bloomc` its alias, whose help is the same.
  assert.match(help.stdout, /bloom check \[--platform [^\]]+\] \[--tsc\]/);
  const checked = node(BLOOMC, ['check', '.'], BLOOM);
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stderr, /bloomc: checked \d+ files \(0 errors/);
  assert.equal(node(BLOOMC, ['nonsense']).status, 2);
});

test('bloom-lang-check --tsc reports a planted boundary error at its .bloom span, and fails', () => {
  const run = node(CHECK, ['--tsc', '--project', TSC_PROJECT], __dirname);
  assert.equal(run.status, 1, run.stderr);
  assert.match(
    run.stderr,
    /error\[B0620\]: TS2345: Argument of type 'string' is not assignable to parameter of type 'RegExp'\./,
  );
  assert.match(run.stderr, /--> \S*tsc-project\/src\/screens\/stamp\.bloom:4:33\n/);
  // The fixtures' 0.x forms warn (B0950); the one error is tsc's.
  assert.match(run.stderr, /checked 5 files with tsc \(1 error, \d+ warnings?\)/);
});

test('the WASI bloomc checks the same files from the working directory', {
  skip: !process.env.BLOOMC_WASM && 'BLOOMC_WASM is not set',
}, async () => {
  const { runWasi } = require('../js/bloomc');
  const wasm = path.resolve(process.env.BLOOMC_WASM);
  assert.ok(fs.existsSync(wasm), wasm);
  const probe = `require(${JSON.stringify(BLOOMC)}).runWasi(${JSON.stringify(wasm)}, ['check', '.'], process.cwd()).then((c) => { process.exitCode = c; })`;
  const run = spawnSync(process.execPath, ['-e', probe], { cwd: BLOOM, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stderr, /bloomc: checked \d+ files \(0 errors/);
  assert.equal(typeof runWasi, 'function');
});

test('on Windows the WASI bloomc is given the .bloom files under a directory, as its own walk finds them', () => {
  const { wasiArgs } = require('../js/bloomc');
  const files = fs
    .readdirSync(BLOOM, { recursive: true })
    .filter((name) => name.endsWith('.bloom') && !name.split(path.sep).includes('node_modules'))
    .map((name) => path.relative(ROOT, path.join(BLOOM, name)).split(path.sep).join('/'))
    .sort();
  assert.ok(files.length > 0);
  const expanded = wasiArgs(['check', 'test/bloom', '--project', 'test'], ROOT, 'win32');
  assert.deepEqual(expanded.slice(1, -2).sort(), files);
  assert.deepEqual(expanded.slice(-2), ['--project', 'test']);
  // Only `check` and `fmt` take a list; elsewhere, and off Windows, nothing changes.
  assert.deepEqual(wasiArgs(['build', 'test/bloom', '--out', 'x'], ROOT, 'win32'), [
    'build',
    'test/bloom',
    '--out',
    'x',
  ]);
  assert.deepEqual(wasiArgs(['check', 'test/bloom'], ROOT, 'linux'), ['check', 'test/bloom']);
});
