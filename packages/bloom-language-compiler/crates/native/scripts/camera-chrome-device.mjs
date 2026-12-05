#!/usr/bin/env node
// The camera's panel over a screen whose chrome (a top toolbar and a bottom toolbar) records its content for the glass, on a real
// emulator: the live preview is not uniform. The preview is black until the camera has opened and streams its first frame (the
// emulator's virtual scene takes several seconds, its picture is a pale poster), so the screen is read every two seconds until the
// preview region holds more than one colour, and the time is reported. Builds `tests/camera-chrome`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/camera-chrome-device.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'camera-chrome-'));
cpSync(join(here, '../tests/camera-chrome'), dir, { recursive: true });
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
adb('shell', 'pm', 'grant', 'so.bloom.camerachrome', 'android.permission.CAMERA');
adb('shell', 'am', 'force-stop', 'so.bloom.camerachrome');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.camerachrome/.MainActivity');
const started = Date.now();

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
// The preview's room: the panel is the lower 60% of the window; its controls are the shutter at the foot, so the band between is only the picture.
const colours = () => {
  const image = decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
  const seen = new Set();
  let darkest = 255;
  let lightest = 0;
  for (let y = Math.round(image.height * 0.45); y < Math.round(image.height * 0.85); y += 6) {
    for (let x = 0; x < image.width; x += 6) {
      const at = (y * image.width + x) * 4;
      const r = image.data[at],
        g = image.data[at + 1],
        b = image.data[at + 2];
      seen.add(`${r >> 4},${g >> 4},${b >> 4}`);
      const luma = (r + g + b) / 3;
      darkest = Math.min(darkest, luma);
      lightest = Math.max(lightest, luma);
    }
  }
  return { distinct: seen.size, spread: lightest - darkest };
};
let live = null;
for (let i = 0; i < 25 && !live; i++) {
  await sleep(2000);
  const now = colours();
  if (now.distinct > 8 && now.spread > 60)
    live = { ...now, seconds: (Date.now() - started) / 1000 };
}
check(
  Boolean(live),
  live
    ? `the preview is not uniform: ${live.distinct} colours, ${live.spread.toFixed(0)} levels apart, after ${live.seconds.toFixed(0)} s`
    : 'the preview stayed uniform for 50 s',
);
adb('shell', 'am', 'force-stop', 'so.bloom.camerachrome');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
