// node --test test/platform-packages.test.mjs: the committed platform packages
// are what napi generates for this version, and the compiler depends on each.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { stageCompiler } from '../scripts/compiler-package.mjs';
import { NPM_DIR, platformPackages, ROOT, withCli } from '../scripts/platform-packages.mjs';

const compiler = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

test('npm/ is what `bun run generate:platforms` writes for this version, bloomc included', (t) => {
  const scratch = mkdtempSync(join(tmpdir(), 'bloom-language-compiler-npm-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  copyFileSync(join(ROOT, 'package.json'), join(scratch, 'package.json'));
  const napi = join(ROOT, '..', 'node_modules', '.bin', 'napi');
  execFileSync(napi, ['create-npm-dirs', '--npm-dir', 'npm'], { cwd: scratch, stdio: 'ignore' });
  const generated = readdirSync(join(scratch, 'npm')).sort();
  assert.deepEqual(
    platformPackages().map(({ platform }) => platform),
    generated,
  );
  for (const platform of generated)
    assert.deepEqual(
      JSON.parse(readFileSync(join(NPM_DIR, platform, 'package.json'), 'utf8')),
      withCli(
        JSON.parse(readFileSync(join(scratch, 'npm', platform, 'package.json'), 'utf8')),
        platform,
      ),
      `npm/${platform}/package.json is stale: run bun run generate:platforms`,
    );
});

test('every platform package ships the licence', () => {
  const licence = readFileSync(join(ROOT, 'LICENSE'), 'utf8');
  for (const { platform, dir } of platformPackages())
    assert.equal(readFileSync(join(dir, 'LICENSE'), 'utf8'), licence, `npm/${platform}/LICENSE`);
});

test('the compiler lists every platform package as an optional workspace dependency', () => {
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(compiler.optionalDependencies ?? {}).sort(([a], [b]) => a.localeCompare(b)),
    ),
    Object.fromEntries(
      platformPackages()
        .map(({ manifest }) => [manifest.name, 'workspace:*'])
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
});

test('the published compiler carries no local addon or bloomc', () => {
  assert.ok(!compiler.files.some((entry) => entry.endsWith('.node') || entry.startsWith('bloomc')));
});

test('every platform package ships its bloomc, and the compiler runs it as `bloomc`', () => {
  for (const { platform, manifest } of platformPackages()) {
    const [cli] = manifest.files.filter((file) => file.startsWith('bloomc.'));
    assert.match(cli, new RegExp(`^bloomc\\.${platform}(\\.exe|\\.wasm)?$`), platform);
  }
  assert.equal(compiler.bin.bloom, './js/bloomc.js');
  assert.equal(compiler.bin.bloomc, './js/bloomc.js');
  assert.equal(compiler.bin['bloom-lang-check'], './js/check.js');
});

test('the SDK carries the two matching source packages and one exact CLI version per platform', (t) => {
  const stage = mkdtempSync(join(tmpdir(), 'bloom-sdk-'));
  t.after(() => rmSync(stage, { recursive: true, force: true }));
  const packed = stageCompiler(stage);
  for (const name of Object.keys(compiler.optionalDependencies))
    assert.equal(packed.optionalDependencies[name], compiler.version, name);
  for (const file of [
    'ui/Package.bloom',
    'ui/Sources/Sidebar/Sidebar.bloom',
    // A module's own manifest: BloomUI's modules declare themselves (`.modules(in: "Sources")`), so the SDK carries them.
    'ui/Sources/Sidebar/Module.bloom',
    // A test target's own manifest: BloomUI's test targets declare themselves (`.modules(in: "Tests")`), and its manifest
    // does not evaluate without them.
    'ui/Tests/SidebarTests/Module.bloom',
    'ui/social/Package.bloom',
    'ui/social/Sources/Stories/StoryViewer.bloom',
  ])
    assert.deepEqual(readFileSync(join(stage, file)), readFileSync(join(ROOT, '..', file)));
  assert.deepEqual(readdirSync(join(stage, 'ui')).sort(), [
    'Package.bloom',
    'Sources',
    'Tests',
    'social',
  ]);
  assert.deepEqual(readdirSync(join(stage, 'ui/social')).sort(), [
    'Package.bloom',
    'Sources',
    'Tests',
  ]);
  assert.ok(JSON.parse(readFileSync(join(stage, 'compatibility.json'), 'utf8')).releases);
  assert.equal(packed.scripts, undefined);
  assert.equal(packed.devDependencies, undefined);
  const [platform] = platformPackages();
  assert.throws(
    () => stageCompiler(stage, [{ manifest: { ...platform.manifest, version: '0.0.0' } }]),
    /optional dependency/,
  );
});
