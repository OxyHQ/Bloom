// node --test test/reuse-prebuilt.test.mjs: a build uploaded by an earlier run is reused only when it is the
// complete build of its target (scripts/reuse-prebuilt.mjs).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { checkBuild, inspect, TARGETS } from '../scripts/reuse-prebuilt.mjs';
import { platformPackages, ROOT } from '../scripts/platform-packages.mjs';

/** The first bytes of a native file of `format` for `machine`. */
function header({ format, machine }) {
  const bytes = Buffer.alloc(256);
  if (format === 'elf') {
    bytes.writeUInt32BE(0x7f454c46, 0);
    bytes.writeUInt16LE(machine, 18);
  } else if (format === 'macho') {
    bytes.writeUInt32LE(0xfeedfacf, 0);
    bytes.writeUInt32LE(machine, 4);
  } else if (format === 'pe') {
    bytes.writeUInt16BE(0x4d5a, 0);
    bytes.writeUInt32LE(0x80, 0x3c);
    bytes.writeUInt32BE(0x50450000, 0x80);
    bytes.writeUInt16LE(machine, 0x84);
  } else bytes.writeUInt32BE(0x0061736d, 0);
  return bytes;
}

/** A directory holding every file of `target`'s platform package, native files formed as `shape` says. */
function build(t, target, shape = TARGETS[target]) {
  const dir = mkdtempSync(join(tmpdir(), 'bloom-reuse-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { manifest } = platformPackages().find(
    ({ platform }) => platform === TARGETS[target].platform,
  );
  for (const file of manifest.files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    const native = /\.(node|wasm)$/.test(file) || /^bloomc\.[^.]+(\.exe)?$/.test(file);
    writeFileSync(join(dir, file), native ? header(shape) : '// loader\n');
  }
  return dir;
}

test('TARGETS names every napi target and its committed platform package', () => {
  const napi = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).napi.targets;
  assert.deepEqual(Object.keys(TARGETS).sort(), [...napi].sort());
  const platforms = platformPackages().map(({ platform }) => platform);
  assert.deepEqual(
    Object.values(TARGETS)
      .map(({ platform }) => platform)
      .sort(),
    platforms,
  );
});

test('a complete build of each target passes', (t) => {
  for (const target of Object.keys(TARGETS)) checkBuild(target, build(t, target));
});

test('a build of another CPU or operating system is refused', (t) => {
  assert.throws(
    () =>
      checkBuild(
        'x86_64-apple-darwin',
        build(t, 'x86_64-apple-darwin', TARGETS['aarch64-apple-darwin']),
      ),
    /not the macho\/0x1000007 of x86_64-apple-darwin/,
  );
  assert.throws(
    () =>
      checkBuild(
        'aarch64-unknown-linux-gnu',
        build(t, 'aarch64-unknown-linux-gnu', TARGETS['x86_64-pc-windows-msvc']),
      ),
    /pe\/0x8664, not the elf\/0xb7/,
  );
});

test('a build with a missing file or an unrecognised native file is refused', (t) => {
  const dir = build(t, 'aarch64-apple-darwin');
  writeFileSync(join(dir, 'bloomc.darwin-arm64'), 'not an executable');
  assert.throws(() => checkBuild('aarch64-apple-darwin', dir), /bloomc.darwin-arm64 is unknown/);
  rmSync(join(dir, 'bloom-language-compiler.darwin-arm64.node'));
  assert.throws(
    () => checkBuild('aarch64-apple-darwin', dir),
    /lacks bloom-language-compiler.darwin-arm64.node/,
  );
  assert.throws(() => checkBuild('riscv64-unknown-linux-gnu', dir), /no platform package is known/);
});

test('inspect reads the format and CPU of a header', () => {
  assert.deepEqual(inspect(header(TARGETS['x86_64-unknown-linux-gnu'])), {
    format: 'elf',
    machine: 0x3e,
  });
  assert.deepEqual(inspect(Buffer.from('#!/bin/sh\n')), { format: 'unknown', machine: 0 });
});
