#!/usr/bin/env node
// A screen pushed over a stack runs edge to edge, as a tab's page does: its scrolling content passes under the system's
// navigation bar (and a scroll's last row rests clear of it), on a real emulator. Builds `tests/edge-pushed` (a root that
// pushes a 60-row scroll), opens the pushed screen by deep link and reads the pixels.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb \
//     node crates/native/scripts/edge-to-edge-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and a device.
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
const adb = (...argv) => execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8' });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const shot = () =>
  decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );

const dir = mkdtempSync(join(tmpdir(), 'edge-pushed-'));
cpSync(join(here, '../tests/edge-pushed'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', 'so.bloom.edge');
adb(
  'shell',
  'am',
  'start',
  '-W',
  '-a',
  'android.intent.action.VIEW',
  '-d',
  'parity://long',
  'so.bloom.edge',
);
await sleep(3500);

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const insets = adb('shell', 'dumpsys', 'window').match(
  /type=navigationBars frame=\[\d+,(\d+)\]\[\d+,(\d+)\]/,
);
const bar = { top: Number(insets[1]), bottom: Number(insets[2]) };
const card = (image, y) => {
  const k = (y * image.width + 60) * 4;
  // A row's card is lighter than the page behind it.
  return image.data[k] + image.data[k + 1] + image.data[k + 2];
};

// Mid-scroll: rows continue inside the navigation bar's band.
adb('shell', 'input', 'swipe', '540', '1800', '540', '900', '150');
await sleep(1500);
const mid = shot();
const band = [];
for (let y = bar.top; y < bar.bottom; y++) band.push(card(mid, y));
check(
  new Set(band).size > 1,
  'scrolling rows pass under the navigation bar (the band holds more than one colour)',
);

// At the end: the last row is fully above the bar.
for (let i = 0; i < 6; i++) {
  adb('shell', 'input', 'swipe', '540', '1800', '540', '100', '100');
  await sleep(500);
}
await sleep(1000);
const end = shot();
const colours = new Set();
for (let y = bar.top; y < bar.bottom; y++) colours.add(card(end, y));
check(
  colours.size === 1,
  'at the end of the scroll the last row rests clear of the bar (the band is the page alone)',
);
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
