#!/usr/bin/env node
/**
 * Packs the compiler with its prebuilt addons, as the release publishes it,
 * without publishing (CI: .github/workflows/language-compiler-binaries.yml).
 *
 *   node scripts/pack-prebuilt.mjs <artifacts-dir> <out-dir> [--skip <platform,...>]
 *
 * `<artifacts-dir>` holds what `napi build --platform` wrote for every target
 * in package.json's `napi.targets` (one addon per platform, and the WASI
 * module with its loader). Each committed platform package (`npm/<platform>`,
 * the manifests the release publishes) gets its built files and is packed; the
 * compiler is packed with every platform package as an optional dependency at
 * its version, as `bun pm pack` writes `workspace:*`. A missing file fails the
 * pack. `--skip` names platforms the run did not build (a pull request's run
 * builds no macOS targets unless it changes what can differ there): they are
 * left out of the pack, and every other one is still required.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { packCompiler } from './pack-compiler.mjs';
import { copyBuilt, platformPackages } from './platform-packages.mjs';

const args = process.argv.slice(2);
const skipAt = args.indexOf('--skip');
const skipped = skipAt === -1 ? [] : (args.splice(skipAt, 2)[1] ?? '').split(',').filter(Boolean);
const [artifacts, out] = args.map((dir) => resolve(dir));
if (!artifacts || !out)
  throw new Error('usage: pack-prebuilt.mjs <artifacts-dir> <out-dir> [--skip <platform,...>]');

mkdirSync(out, { recursive: true });

const all = platformPackages();
const unknown = skipped.filter((name) => !all.some(({ platform }) => platform === name));
if (unknown.length) throw new Error(`--skip names no platform package: ${unknown.join(', ')}`);
const platforms = all.filter(({ platform }) => !skipped.includes(platform));
const stage = mkdtempSync(join(tmpdir(), 'bloom-language-compiler-'));
try {
  for (const { platform, dir } of platforms)
    cpSync(dir, join(stage, 'npm', platform), { recursive: true });
  const copied = copyBuilt(artifacts, (platform) => join(stage, 'npm', platform));
  const missing = platforms.filter(({ platform }) => !copied.includes(platform));
  if (missing.length)
    throw new Error(
      `${artifacts} has no build for ${missing.map(({ platform }) => platform).join(', ')}`,
    );
  // Use the same packer as Oxy's release job. The CLI is a file in each platform
  // package, so checking only the addon's entry point would miss a dropped binary.
  for (const { platform } of platforms) {
    execFileSync('bun', ['pm', 'pack', '--ignore-scripts', '--destination', out], {
      cwd: join(stage, 'npm', platform),
      stdio: 'inherit',
    });
  }
  packCompiler(out, platforms);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
