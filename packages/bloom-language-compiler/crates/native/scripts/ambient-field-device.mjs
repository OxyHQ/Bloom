#!/usr/bin/env node
// The ambient field on a real emulator: it is drawn (the foot of the frame is not the page's colour), it drifts
// (two captures seconds apart differ), it keeps still when the system's animations are off, and it costs no more than
// DriftFps frames a second (the drift is redrawn at 30 Hz, from one clock, in the draw phase: a static screen draws
// none). Builds `tests/ambient-field`, opens it and reads the pixels and `dumpsys gfxinfo`.
//
//   ANDROID_SERIAL=emulator-5574 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb \
//     node crates/native/scripts/ambient-field-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and an emulator (never a phone in use). An emulator's
// software renderer is slower than a phone's: the frame times it prints are an upper bound, the frame count is exact.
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
const shot = () =>
  decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );

const dir = mkdtempSync(join(tmpdir(), 'ambient-field-'));
cpSync(join(here, '../tests/ambient-field'), dir, { recursive: true });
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

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const open = async () => {
  adb('shell', 'am', 'force-stop', 'so.bloom.ambient');
  adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.ambient/.MainActivity');
  await sleep(3500);
};
const differing = (a, b, from, to) => {
  let count = 0;
  for (let y = from; y < to; y += 4) {
    for (let x = 0; x < a.width; x += 4) {
      const k = (y * a.width + x) * 4;
      if (
        Math.abs(a.data[k] - b.data[k]) +
          Math.abs(a.data[k + 1] - b.data[k + 1]) +
          Math.abs(a.data[k + 2] - b.data[k + 2]) >
        6
      )
        count++;
    }
  }
  return count;
};
const saved = adb('shell', 'settings', 'get', 'global', 'animator_duration_scale').trim();
try {
  adb('shell', 'settings', 'put', 'global', 'animator_duration_scale', '1');
  await open();
  const first = shot();
  const foot = Math.round(first.height * 0.8);
  // The page's colour is a flat fill: the field makes the foot of the frame vary from side to side.
  const left = first.data.slice((foot * first.width + 20) * 4, (foot * first.width + 20) * 4 + 3);
  const right = first.data.slice(
    (foot * first.width + first.width - 20) * 4,
    (foot * first.width + first.width - 20) * 4 + 3,
  );
  check(
    Math.abs(left[0] - right[0]) + Math.abs(left[1] - right[1]) + Math.abs(left[2] - right[2]) > 12,
    "the foot of the frame is coloured, not the page's flat fill",
  );
  adb('shell', 'dumpsys', 'gfxinfo', 'so.bloom.ambient', 'reset');
  await sleep(3000);
  const later = shot();
  check(
    differing(first, later, foot, first.height) > 50,
    'the field drifts (the foot differs between captures 3 s apart)',
  );
  await sleep(4000);
  const stats = adb('shell', 'dumpsys', 'gfxinfo', 'so.bloom.ambient');
  const frames = Number(stats.match(/Total frames rendered: (\d+)/)?.[1] ?? 0);
  const p50 = stats.match(/50th percentile: (\d+)ms/)?.[1];
  const p90 = stats.match(/90th percentile: (\d+)ms/)?.[1];
  console.log(
    `     ${frames} frames in about 7 s (${(frames / 7).toFixed(1)} a second), 50th percentile ${p50} ms, 90th ${p90} ms (an emulator's software renderer)`,
  );
  check(
    frames / 7 <= 36,
    "the field is redrawn at about 30 frames a second, not at the display's rate",
  );
  // The system's animations off: the field is still.
  adb('shell', 'settings', 'put', 'global', 'animator_duration_scale', '0');
  await open();
  const still = shot();
  await sleep(3000);
  const stiller = shot();
  check(
    differing(still, stiller, foot, still.height) === 0,
    "the field keeps still while the system's animations are off",
  );
} finally {
  adb(
    'shell',
    'settings',
    'put',
    'global',
    'animator_duration_scale',
    saved === 'null' ? '1' : saved,
  );
}
if (!failures.length) rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
