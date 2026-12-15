// Oxy's release:pack hook and the platform matrix use this same packing path.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { stageCompiler } from './compiler-package.mjs';

export function packCompiler(out, platforms) {
  const stage = mkdtempSync(join(tmpdir(), 'bloom-sdk-'));
  try {
    stageCompiler(stage, platforms);
    mkdirSync(out, { recursive: true });
    execFileSync('bun', ['pm', 'pack', '--ignore-scripts', '--destination', out], {
      cwd: stage,
      stdio: 'inherit',
    });
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('usage: pack-compiler.mjs <out-dir>');
  packCompiler(resolve(process.argv[2]));
}
