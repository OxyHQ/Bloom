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
const shot = () =>
  decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );

const dir = mkdtempSync(join(tmpdir(), 'chrome-behind-'));
cpSync(join(here, '../tests/chrome-behind'), dir, { recursive: true });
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
const windowText = () => adb('shell', 'dumpsys', 'window');
const frame = (type) => {
  const m = windowText().match(
    new RegExp(`type=${type} frame=\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]`),
  );
  return m ? { top: Number(m[2]), bottom: Number(m[4]) } : { top: 0, bottom: 0 };
};
const status = frame('statusBars');
const nav = frame('navigationBars');
// The top inset of the display cutout (0 without one): `cmd overlay enable com.android.internal.display.cutout.emulation.tall` makes it tall.
const cutoutTop = Number(
  windowText().match(/DisplayCutout\{insets=Rect\(\d+, (\d+) - \d+, \d+\)/)?.[1] ?? 0,
);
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
  adb(
    'shell',
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    `parity://${route}`,
    'so.bloom.chrome',
  );
  await sleep(wait);
};
// `ms` is the swipe's time: a slow one scrolls by its distance, a quick one flings the page to its end.
const scroll = async (swipes, to, ms = 100) => {
  for (let i = 0; i < swipes; i++) {
    adb(
      'shell',
      'input',
      'swipe',
      '540',
      String(Math.round(nav.top * 0.75)),
      '540',
      String(to),
      String(ms),
    );
    await sleep(450);
  }
  await sleep(1200);
};

for (const route of ['behind', 'pushed', 'nested']) {
  await open(route);
  await scroll(1, 900, 900);
  const midPng = execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], {
    maxBuffer: 1 << 28,
  });
  writeFileSync(join(dir, `${route}-mid.png`), midPng);
  const mid = decode(midPng);
  check(rows(mid, 0, status.bottom) > 0, `${route}: rows pass behind the status bar`);
  // The display cutout's inset can be taller than the status bar: rows show in all of it, none clipped at its edge.
  check(
    rows(mid, 0, Math.max(cutoutTop, status.bottom)) >= Math.max(cutoutTop, status.bottom) * 0.5,
    `${route}: rows fill the cutout's strip (0..${cutoutTop})`,
  );
  check(
    rows(mid, status.bottom, status.bottom + 120) > 0,
    `${route}: rows pass behind the transparent top toolbar`,
  );
  check(
    rows(mid, nav.top, nav.bottom) > 0,
    `${route}: rows pass behind the navigation bar's strip`,
  );
  await scroll(6, 100);
  const end = shot();
  // The composer is about 115 px high above the strip; the last row rests above all of it, with its clearance.
  let last = 0;
  for (let y = nav.top - 1; y > nav.top / 2; y--)
    if (isRow(pixel(end, 15, y))) {
      last = y;
      break;
    }
  check(
    last > 0 && nav.top - last >= 120,
    `${route}: at the end the last row (y=${last}) rests clear of the composer (strip at ${nav.top})`,
  );
  writeFileSync(
    join(dir, `${route}.png`),
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
}

// `.scrollEdge(.soft)`: Apple's soft edge in the safe areas of both edges. A screen of one solid block scrolled under both: the pixels of a column
// are the mask itself. At the top the block is clear at the window's edge and whole from the inset (the status bar and the cutout) plus the extension
// (40 dp), with nothing faded over the toolbar below; at the foot it is clear at the window's edge and whole from the gesture bar plus the extension. The
// curve is a smoothstep: no step between two pixels over 2 levels of 255, and no slope where it starts and where it ends.
await open('soft');
await scroll(1, 900, 900);
{
  const soft = shot();
  const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
  const extension = Math.round(40 * density);
  const inset = Math.max(cutoutTop, status.bottom);
  const foot = soft.height - nav.top;
  const page = pixel(soft, 15, 2);
  const block = pixel(soft, 15, Math.round(soft.height / 2));
  const channel = [0, 1, 2].reduce(
    (best, i) => (Math.abs(block[i] - page[i]) > Math.abs(block[best] - page[best]) ? i : best),
    0,
  );
  const level = (y) => pixel(soft, 15, y)[channel];
  const alpha = (y) => (level(y) - page[channel]) / (block[channel] - page[channel]);
  check(
    Math.abs(block[channel] - page[channel]) > 100,
    `soft: the block and the page differ enough to read the mask (${block.join(',')} on ${page.join(',')})`,
  );
  check(
    alpha(2) < 0.02,
    `soft: the block is clear at the window's top (alpha ${alpha(2).toFixed(2)})`,
  );
  const topEnd = inset + extension;
  check(
    alpha(topEnd + 6) > 0.98,
    `soft: it is whole ${extension} px past the inset (${inset} + ${extension}: alpha ${alpha(topEnd + 6).toFixed(2)})`,
  );
  let faded = 1;
  for (let y = topEnd + 6; y < nav.top - 200; y += 8) faded = Math.min(faded, alpha(y));
  check(
    faded > 0.98,
    `soft: nothing fades below it, over the toolbar and the page (the lowest alpha is ${faded.toFixed(2)})`,
  );
  const steps = [];
  for (let y = 0; y < topEnd + 6; y++) steps.push(Math.abs(level(y + 1) - level(y)));
  const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;
  // The mask is 8 bits: over a contrast of 200 levels (this block on this page) one step of its alpha is a level, so a single pixel jumps by one to three
  // levels whatever the curve (its steepest is 1.3 a pixel at the top and 1.8 at the foot). The slope is read over four pixels and must stay under 2.5; under 2 a pixel would
  // need a fade of about 380 px.
  const slope = (list) =>
    Math.max(
      ...list.slice(0, -4).map((_, i) => (list[i] + list[i + 1] + list[i + 2] + list[i + 3]) / 4),
    );
  check(
    slope(steps) < 2.5,
    `soft top: the slope never passes 2.5 levels of 255 a pixel, read over four (${slope(steps).toFixed(2)}; the biggest single step is ${Math.max(...steps)})`,
  );
  check(
    mean(steps.slice(0, 8)) < 0.5,
    `soft top: no slope where it starts (the first 8 steps average ${mean(steps.slice(0, 8)).toFixed(2)})`,
  );
  check(
    mean(steps.slice(topEnd - 8, topEnd)) < 0.5,
    `soft top: no slope where it ends (the last 8 steps average ${mean(steps.slice(topEnd - 8, topEnd)).toFixed(2)})`,
  );
  const bottomStart = soft.height - (foot + extension);
  check(
    alpha(soft.height - 3) < 0.02,
    `soft: the block is clear at the window's foot (alpha ${alpha(soft.height - 3).toFixed(2)})`,
  );
  check(
    alpha(bottomStart - 6) > 0.98,
    `soft: it is whole above the gesture bar and the extension (${foot} + ${extension}: alpha ${alpha(bottomStart - 6).toFixed(2)})`,
  );
  const down = [];
  for (let y = bottomStart - 6; y < soft.height - 2; y++)
    down.push(Math.abs(level(y + 1) - level(y)));
  check(
    slope(down) < 2.5,
    `soft bottom: the slope never passes 2.5 levels of 255 a pixel, read over four (${slope(down).toFixed(2)}; the biggest single step is ${Math.max(...down)})`,
  );
  check(
    mean(down.slice(0, 14)) < 0.5,
    `soft bottom: no slope where it starts (${mean(down.slice(0, 14)).toFixed(2)})`,
  );
  check(
    mean(down.slice(-8)) < 0.5,
    `soft bottom: no slope where it ends (${mean(down.slice(-8)).toFixed(2)})`,
  );
  writeFileSync(
    join(tmpdir(), 'soft-solid.png'),
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
}
// The same with rows of text under both edges, for the eye: the pictures are left in the temporary directory.
await open('softfeed');
await scroll(1, 900, 900);
writeFileSync(
  join(tmpdir(), 'soft-feed.png'),
  execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
);
console.log(
  `soft pictures: ${join(tmpdir(), 'soft-solid.png')}, ${join(tmpdir(), 'soft-feed.png')}`,
);

// Bloom's scroll edge kept: the page's colour solid over the status bar once the page is scrolled.
await open('veil');
await scroll(1, 900, 900);
const veil = shot();
check(
  rows(veil, 0, status.bottom) === 0,
  'veil: the page colour is solid over the status bar (no row shows through it)',
);
check(rows(veil, nav.top, nav.bottom) > 0, 'veil: rows still pass behind the navigation bar strip');
console.log(`captures in ${dir}`);
if (!failures.length) rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
