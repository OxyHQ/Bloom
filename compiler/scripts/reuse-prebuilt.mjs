#!/usr/bin/env node
/**
 * Checks that a build CI uploaded earlier is the build of the target it is named for, before the release
 * stages it instead of building it again (scripts/reuse-prebuilt.sh, CI: .github/workflows/language-compiler-binaries.yml).
 *
 *   node scripts/reuse-prebuilt.mjs check <rust-target> <artifact-dir>
 *
 * `<artifact-dir>` is one `addon-<target>` artifact. It must hold every file of the target's platform package
 * (`npm/<platform>/package.json` `files`), and each native file (the addon and bloomc) must be an executable
 * format of that target's operating system and CPU, so an artifact of the wrong platform, or a truncated one,
 * is never packed under another platform's name.
 */
import { existsSync, openSync, readSync, closeSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { platformPackages } from './platform-packages.mjs';

/** Each napi target of compiler/package.json: its platform package, and the binary format and CPU its native files carry. */
export const TARGETS = {
  'x86_64-unknown-linux-gnu': { platform: 'linux-x64-gnu', format: 'elf', machine: 0x3e },
  'aarch64-unknown-linux-gnu': { platform: 'linux-arm64-gnu', format: 'elf', machine: 0xb7 },
  'x86_64-pc-windows-msvc': { platform: 'win32-x64-msvc', format: 'pe', machine: 0x8664 },
  'x86_64-apple-darwin': { platform: 'darwin-x64', format: 'macho', machine: 0x01000007 },
  'aarch64-apple-darwin': { platform: 'darwin-arm64', format: 'macho', machine: 0x0100000c },
  'wasm32-wasip1-threads': { platform: 'wasm32-wasi', format: 'wasm', machine: 0 },
};

/** The executable format of `head` (a file's first bytes), and its CPU: `{ format: 'unknown' }` when it is none of them. */
export function inspect(head) {
  if (head.length >= 20 && head.readUInt32BE(0) === 0x7f454c46)
    return { format: 'elf', machine: head.readUInt16LE(18) };
  // Mach-O 64-bit, little endian (every Apple target here).
  if (head.length >= 8 && head.readUInt32LE(0) === 0xfeedfacf)
    return { format: 'macho', machine: head.readUInt32LE(4) };
  if (head.length >= 4 && head.readUInt32BE(0) === 0x0061736d)
    return { format: 'wasm', machine: 0 };
  if (head.length >= 0x40 && head.readUInt16BE(0) === 0x4d5a) {
    const pe = head.readUInt32LE(0x3c);
    if (pe + 6 <= head.length && head.readUInt32BE(pe) === 0x50450000)
      return { format: 'pe', machine: head.readUInt16LE(pe + 4) };
  }
  return { format: 'unknown', machine: 0 };
}

/** Whether a platform package's file is a native binary (the addon, bloomc) rather than a JavaScript loader. */
const isBinary = (file) => /\.(node|wasm)$/.test(file) || /^bloomc\.[^.]+(\.exe)?$/.test(file);

function head(path) {
  const fd = openSync(path, 'r');
  try {
    const buffer = Buffer.alloc(4096);
    return buffer.subarray(0, readSync(fd, buffer, 0, buffer.length, 0));
  } finally {
    closeSync(fd);
  }
}

/** Throws unless `dir` holds a complete, correctly formed build of `target`. Returns the platform package's name. */
export function checkBuild(target, dir) {
  const expected = TARGETS[target];
  if (!expected) throw new Error(`no platform package is known for the target ${target}`);
  const pkg = platformPackages().find(({ platform }) => platform === expected.platform);
  if (!pkg) throw new Error(`npm/${expected.platform} (the package of ${target}) does not exist`);
  for (const file of pkg.manifest.files) {
    const path = join(dir, file);
    if (!existsSync(path))
      throw new Error(`${dir} lacks ${file}, which ${pkg.manifest.name} ships`);
    if (!isBinary(file)) continue;
    const found = inspect(head(path));
    if (found.format !== expected.format || found.machine !== expected.machine)
      throw new Error(
        `${file} is ${found.format}/0x${found.machine.toString(16)}, not the ${expected.format}/0x${expected.machine.toString(16)} of ${target}`,
      );
  }
  return pkg.manifest.name;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, target, dir] = process.argv.slice(2);
  if (command !== 'check' || !target || !dir)
    throw new Error('usage: reuse-prebuilt.mjs check <rust-target> <artifact-dir>');
  console.log(`${target}: ${checkBuild(target, resolve(dir))}`);
}
