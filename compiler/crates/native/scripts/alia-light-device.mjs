#!/usr/bin/env node
// Alia's light on a real emulator (`.aliaLight()`): it is drawn round the lit pill and not round its twin, it
// travels (two captures a second apart differ), a paused light and the system's "Remove animations" keep it still,
// and it holds a frame budget (30 frames a second, each within 33 ms). Builds `tests/alia-light`, opens it, reads the pixels and `dumpsys gfxinfo`.
//
//   ANDROID_SERIAL=emulator-5578 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb \
//     node crates/native/scripts/alia-light-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and an emulator (never a phone in use). An emulator's
// software renderer is slower than a phone's GPU: the frame times it prints are an upper bound, the frame count is exact.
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

const dir = mkdtempSync(join(tmpdir(), 'alia-light-'));
cpSync(join(here, '../tests/alia-light'), dir, { recursive: true });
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
  adb('shell', 'am', 'force-stop', 'so.bloom.light');
  adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.light/.MainActivity');
  await sleep(3500);
};
const at = (image, x, y) => {
  const k = (y * image.width + x) * 4;
  return [image.data[k], image.data[k + 1], image.data[k + 2]];
};
const distance = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
/** The boxes of the two green pills (the buttons' fill), left to right, from the pixels. */
const pills = (image) => {
  const green = (p) => p[1] > 170 && p[0] < 90 && p[2] < 90;
  const rows = [];
  for (let y = 0; y < image.height; y++) {
    let left = -1;
    let right = -1;
    for (let x = 0; x < image.width; x++) {
      if (green(at(image, x, y))) {
        if (left < 0) left = x;
        right = x;
      }
    }
    if (left >= 0 && right - left > 120) rows.push({ y, left, right });
  }
  if (!rows.length) throw new Error('no pill on the screen');
  const top = rows[0].y;
  const bottom = rows[rows.length - 1].y;
  // The two pills sit on one row: the widest gap between green columns at the pills' middle splits them.
  const mid = Math.round((top + bottom) / 2);
  const xs = [];
  for (let x = 0; x < image.width; x++) if (green(at(image, x, mid))) xs.push(x);
  let gap = 0;
  let cut = 0;
  for (let i = 1; i < xs.length; i++) {
    if (xs[i] - xs[i - 1] > gap) {
      gap = xs[i] - xs[i - 1];
      cut = i;
    }
  }
  return [
    { left: xs[0], right: xs[cut - 1], top, bottom },
    { left: xs[cut], right: xs[xs.length - 1], top, bottom },
  ];
};
/** How far the pixels of a ring 8 to 28 px outside a box are from the page's own colour (sampled sparsely). */
const halo = (image, box, page) => {
  let most = 0;
  let lit = 0;
  for (let y = box.top - 28; y <= box.bottom + 28; y += 2) {
    for (let x = box.left - 28; x <= box.right + 28; x += 2) {
      const outside =
        x < box.left - 8 || x > box.right + 8 || y < box.top - 8 || y > box.bottom + 8;
      if (!outside || x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
      const d = distance(at(image, x, y), page);
      if (d > 12) lit++;
      most = Math.max(most, d);
    }
  }
  return { most, lit };
};
const differing = (a, b, box, margin) => {
  let count = 0;
  for (let y = Math.max(0, box.top - margin); y <= box.bottom + margin; y += 2) {
    for (let x = Math.max(0, box.left - margin); x <= box.right + margin; x += 2) {
      if (distance(at(a, x, y), at(b, x, y)) > 10) count++;
    }
  }
  return count;
};

const saved = adb('shell', 'settings', 'get', 'global', 'animator_duration_scale').trim();
try {
  adb('shell', 'settings', 'put', 'global', 'animator_duration_scale', '1');
  await open();
  const first = shot();
  const [lit, plain] = pills(first);
  const page = at(first, 8, first.height / 2);
  const litHalo = halo(first, lit, page);
  const plainHalo = halo(first, plain, page);
  console.log(
    `     halo: lit ${litHalo.lit} px off the page (strongest ${litHalo.most}), twin ${plainHalo.lit} (strongest ${plainHalo.most})`,
  );
  check(litHalo.lit > 60 && litHalo.most > 40, 'the lit pill has a coloured halo past its edge');
  check(plainHalo.lit === 0, 'its twin without the light has none');

  await sleep(1000);
  const later = shot();
  check(
    differing(first, later, lit, 28) > 80,
    'the light travels (the halo differs between captures a second apart)',
  );
  check(differing(first, later, plain, 28) === 0, 'and only on the lit pill');

  // The paused card (a `true` second argument) is where the orbit rests: it does not move while the other does.
  const cardTop = Math.round(lit.bottom + 60);
  const card = { left: 0, right: first.width, top: cardTop, bottom: cardTop + 200 };
  check(
    differing(first, later, card, 0) === 0,
    'a paused light keeps still while another one travels',
  );

  adb('shell', 'dumpsys', 'gfxinfo', 'so.bloom.light', 'reset');
  await sleep(4000);
  const stats = adb('shell', 'dumpsys', 'gfxinfo', 'so.bloom.light');
  const frames = Number(stats.match(/Total frames rendered: (\d+)/)?.[1] ?? 0);
  const janky = stats.match(/Janky frames: (\d+) \(([\d.]+)%\)/);
  const p50 = stats.match(/50th percentile: (\d+)ms/)?.[1];
  const p90 = stats.match(/90th percentile: (\d+)ms/)?.[1];
  const p99 = stats.match(/99th percentile: (\d+)ms/)?.[1];
  console.log(
    `     ${frames} frames in 4 s (${(frames / 4).toFixed(1)} a second), 50th percentile ${p50} ms, 90th ${p90} ms, 99th ${p99} ms, janky ${janky?.[1]} (${janky?.[2]}%) (an emulator's software renderer)`,
  );
  check(
    frames / 4 >= 20 && frames / 4 <= 36,
    "the light is redrawn at about 30 frames a second, not at the display's rate",
  );
  check(
    Number(p90) <= 33,
    'and a frame with the light fits the 33 ms of that rate (90th percentile)',
  );

  // "Remove animations": the light rests, and asks for no frame.
  adb('shell', 'settings', 'put', 'global', 'animator_duration_scale', '0');
  await open();
  const still = shot();
  await sleep(2500);
  const stiller = shot();
  check(
    differing(still, stiller, lit, 28) === 0,
    "the light keeps still while the system's animations are off",
  );
  check(halo(still, lit, page).lit > 60, 'and is still drawn, at its resting place');
  adb('shell', 'dumpsys', 'gfxinfo', 'so.bloom.light', 'reset');
  await sleep(3000);
  const idle = Number(
    adb('shell', 'dumpsys', 'gfxinfo', 'so.bloom.light').match(
      /Total frames rendered: (\d+)/,
    )?.[1] ?? 0,
  );
  console.log(`     ${idle} frames in 3 s with the animations off`);
  check(idle <= 3, 'a resting light costs no frames');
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
