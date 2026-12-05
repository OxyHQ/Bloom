#!/usr/bin/env node
// The page's colour in the dark `gemies` preset, on a real emulator: a stack's screen is painted with the preset's `card`
// (`#203b19`), not its near-black `background` (`#001200`), as React Native and the designs' captures show. Builds `tests/page-color`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/page-color-device.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode } from '../../../scripts/visual-parity/png.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const dir = mkdtempSync(join(tmpdir(), 'page-color-'));
cpSync(join(here, '../tests/page-color'), dir, { recursive: true });
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};
run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
run(
  process.env.GRADLE ?? 'gradle',
  ['--offline', ':app:assembleDebug', '--console=plain', '-q'],
  join(dir, '.bloom/native/android'),
);
adb('install', '-r', join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'));
adb('shell', 'am', 'force-stop', 'so.bloom.pagecolor');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.pagecolor/.MainActivity');
await sleep(3500);
const shot = decode(
  execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
);
const at = (x, y) => [...shot.data.slice((y * shot.width + x) * 4, (y * shot.width + x) * 4 + 3)];
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 3);
const middle = at(Math.round(shot.width * 0.8), Math.round(shot.height * 0.5));
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
check(
  near(middle, [0x20, 0x3b, 0x19]),
  `an empty region of a dark screen is the preset's card, #203b19 (it is #${middle.map((v) => v.toString(16).padStart(2, '0')).join('')})`,
);
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
