#!/usr/bin/env node
// A screen's content passes behind its floating chrome, on a real emulator: behind the transparent top toolbar and the
// status bar (with `.scrollEdge(.none)`), behind a composer in the bottom toolbar and the navigation bar's strip, with
// the last row resting clear of the composer, on the stack's root and on a pushed screen; and, with Bloom's scroll edge
// kept, the page's colour solid over the status bar. Builds `tests/chrome-behind`, opens each route by deep link and
// reads the pixels.
//
//   ANDROID_SERIAL=emulator-5574 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb \
//     node crates/native/scripts/chrome-behind-device.mjs [--keep dir]
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and an emulator (never a phone in use).
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
const shot = () => decode(execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }));

const dir = mkdtempSync(join(tmpdir(), 'chrome-behind-'));
cpSync(join(here, '../tests/chrome-behind'), dir, { recursive: true });
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};
run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
run(process.env.GRADLE ?? 'gradle', ['--offline', ':app:assembleDebug', '--console=plain', '-q'], join(dir, '.bloom/native/android'));
adb('install', '-r', join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'));

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const windowText = () => adb('shell', 'dumpsys', 'window');
const frame = (type) => {
  const m = windowText().match(new RegExp(`type=${type} frame=\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]`));
  return m ? { top: Number(m[2]), bottom: Number(m[4]) } : { top: 0, bottom: 0 };
};
const status = frame('statusBars');
const nav = frame('navigationBars');
// The top inset of the display cutout (0 without one): `cmd overlay enable com.android.internal.display.cutout.emulation.tall` makes it tall.
const cutoutTop = Number(windowText().match(/DisplayCutout\{insets=Rect\(\d+, (\d+) - \d+, \d+\)/)?.[1] ?? 0);
const pixel = (image, x, y) => {
  const k = (y * image.width + x) * 4;
  return [image.data[k], image.data[k + 1], image.data[k + 2]];
};
// A row of the feed is the saturated primary on the page's pale background. Rows are 137 px apart with a 21 px gap,
// so a band holds rows when any of its pixels is one.
const isRow = ([r, g, b]) => b - g > 90 && r < 215;
const rows = (image, from, to, x = 15) => {
  let count = 0;
  for (let y = from; y < to; y++) if (isRow(pixel(image, x, y))) count++;
  return count;
};
const open = async (route, wait = 3500) => {
  adb('shell', 'am', 'force-stop', 'so.bloom.chrome');
  adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', `parity://${route}`, 'so.bloom.chrome');
  await sleep(wait);
};
// `ms` is the swipe's time: a slow one scrolls by its distance, a quick one flings the page to its end.
const scroll = async (swipes, to, ms = 100) => {
  for (let i = 0; i < swipes; i++) {
    adb('shell', 'input', 'swipe', '540', String(Math.round(nav.top * 0.75)), '540', String(to), String(ms));
    await sleep(450);
  }
  await sleep(1200);
};

for (const route of ['behind', 'pushed', 'nested']) {
  await open(route);
  await scroll(1, 900, 900);
  const midPng = execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 });
  writeFileSync(join(dir, `${route}-mid.png`), midPng);
  const mid = decode(midPng);
  check(rows(mid, 0, status.bottom) > 0, `${route}: rows pass behind the status bar`);
  // The display cutout's inset can be taller than the status bar: rows show in all of it, none clipped at its edge.
  check(rows(mid, 0, Math.max(cutoutTop, status.bottom)) >= Math.max(cutoutTop, status.bottom) * 0.5, `${route}: rows fill the cutout's strip (0..${cutoutTop})`);
  check(rows(mid, status.bottom, status.bottom + 120) > 0, `${route}: rows pass behind the transparent top toolbar`);
  check(rows(mid, nav.top, nav.bottom) > 0, `${route}: rows pass behind the navigation bar's strip`);
  await scroll(6, 100);
  const end = shot();
  // The composer is about 115 px high above the strip; the last row rests above all of it, with its clearance.
  let last = 0;
  for (let y = nav.top - 1; y > nav.top / 2; y--) if (isRow(pixel(end, 15, y))) { last = y; break; }
  check(last > 0 && nav.top - last >= 120, `${route}: at the end the last row (y=${last}) rests clear of the composer (strip at ${nav.top})`);
  writeFileSync(join(dir, `${route}.png`), execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }));
}

// `.scrollEdge(.soft)`: the content fades into the page under the toolbar and the status bar: none of it over the status bar, all of it below the toolbar's foot,
// the page's own colour in the strip (no veil, no band of another colour), and no line across the fade.
await open('soft');
await scroll(1, 900, 900);
{
  const soft = shot();
  const status0 = status.bottom;
  const strip = rows(soft, 0, Math.max(cutoutTop, status0));
  check(strip === 0, `soft: no row shows over the status bar (${strip} px of rows in 0..${Math.max(cutoutTop, status0)})`);
  // The page's colour: a pixel between two rows far down the page.
  let page = null;
  for (let y = Math.round(soft.height * 0.5); y < Math.round(soft.height * 0.5) + 400 && !page; y++) if (!isRow(pixel(soft, 15, y))) page = pixel(soft, 15, y);
  const over = pixel(soft, 15, 10);
  check(page !== null && over.every((v, i) => Math.abs(v - page[i]) <= 8), `soft: the status bar strip is the page's own colour (${over.join(',')} against ${page?.join(',')})`);
  const low = Math.round(soft.height * 0.3);
  check(rows(soft, low, low + 200) > 0, 'soft: the content is whole below the fade');
  // The fade is gradual: the share of row ink grows with the depth, never a step of more than a third of a row's colour at once.
  const strength = (y) => {
    const [r, g, b] = pixel(soft, 15, y);
    return Math.max(0, (b - g) / 150);
  };
  // A row's ink, as the most of a 24 px window (rows are 21 px apart: a gap between two would read as an edge).
  const window = (y) => {
    let most = 0;
    for (let k = 0; k < 24; k++) most = Math.max(most, strength(y + k));
    return most;
  };
  const profile = [];
  for (let y = 0; y < Math.round(soft.height * 0.2); y += 24) profile.push(window(y));
  const biggest = Math.max(...profile.slice(1).map((v, i) => Math.abs(v - profile[i])));
  check(biggest < 0.45, `soft: no hard edge across the fade (the biggest step is ${biggest.toFixed(2)} of a row's colour: ${profile.map((v) => v.toFixed(1)).join(' ')})`);
}

// Bloom's scroll edge kept: the page's colour solid over the status bar once the page is scrolled.
await open('veil');
await scroll(1, 900, 900);
const veil = shot();
check(rows(veil, 0, status.bottom) === 0, 'veil: the page colour is solid over the status bar (no row shows through it)');
check(rows(veil, nav.top, nav.bottom) > 0, 'veil: rows still pass behind the navigation bar strip');
console.log(`captures in ${dir}`);
if (!failures.length) rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
