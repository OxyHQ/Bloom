#!/usr/bin/env node
// A drawer with a bar of its own at each end, on a real emulator: its header is a view of the app's (a logo, a title and a row of three buttons) in a
// `TopToolbar(...).presentation(.content)` with no capsule, its foot a view of the app's in `.bottomToolbar`, and the list of thirty rows scrolls BEHIND both
// with `.scrollEdge(.softToolbar)` fading it over 56 dp at each bar's edge. The first and the last row rest clear of the bars. `stacked` is the same drawer
// as a fixed header over a list that grows (no wrapper scroll takes its height). Builds `tests/drawer-toolbars`, opens each route by deep link and reads
// the pixels of a column (x = 10) that the text never reaches: rows are one solid colour, so the column is the fade and nothing else.
//
//   ANDROID_SERIAL=emulator-5598 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/drawer-toolbars-device.mjs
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
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const shot = () =>
  decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );

const dir = mkdtempSync(join(tmpdir(), 'drawer-toolbars-'));
cpSync(join(here, '../tests/drawer-toolbars'), dir, { recursive: true });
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
adb('shell', 'cmd', 'uimode', 'night', 'yes');

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
const ramp = Math.round(56 * density);
const nodes = () => {
  adb('shell', 'uiautomator', 'dump', '/sdcard/drawer.xml');
  const out = [];
  for (const m of adb('shell', 'cat', '/sdcard/drawer.xml').matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (box)
      out.push({ text: attr.text, desc: attr['content-desc'], box: box.slice(1).map(Number) });
  }
  return out;
};
const named = (list, name) => list.find((n) => n.desc === name || n.text === name);
const open = async (route) => {
  adb('shell', 'am', 'force-stop', 'so.bloom.drawer');
  adb(
    'shell',
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    `drawer://${route}`,
    'so.bloom.drawer',
  );
  await sleep(3500);
};
const scroll = async (distance, ms) => {
  adb('shell', 'input', 'swipe', '340', '1500', '340', String(1500 - distance), String(ms));
  await sleep(1500);
};
const pixel = (image, x, y) => {
  const k = (y * image.width + x) * 4;
  return [image.data[k], image.data[k + 1], image.data[k + 2]];
};
const X = 10;

for (const route of ['free', 'stacked']) {
  await open(route);
  const rest = nodes();
  const search = named(rest, 'Search');
  const catalog = named(rest, 'Catalog');
  const plus = named(rest, 'New');
  check(Boolean(search && catalog && plus), `${route}: the header's three buttons are there`);
  if (search && catalog && plus) {
    const row = [search, catalog, plus];
    const centre = (n) => (n.box[1] + n.box[3]) / 2;
    check(
      row.every((n) => Math.abs(centre(n) - centre(search)) <= 6) &&
        row.every((n) => n.box[2] - n.box[0] >= 44) &&
        search.box[2] <= catalog.box[0] &&
        catalog.box[2] <= plus.box[0],
      `${route}: they are one row of buttons, not a stack squashed in a capsule`,
    );
    check(named(rest, 'Gemies') !== undefined, `${route}: the header's title is drawn`);
  }
  const first = named(rest, 'Chat 0');
  check(
    first !== undefined && search !== undefined && first.box[1] >= search.box[3] - 2,
    `${route}: the first row rests below the header (row at y ${first?.box[1]}, buttons end at ${search?.box[3]})`,
  );
  const listed = rest.filter((n) => /^Chat \d+$/.test(n.text)).length;
  check(listed >= 8, `${route}: the list has height (${listed} rows drawn)`);
  const newChat = named(rest, 'New chat');
  check(newChat !== undefined, `${route}: the foot's two rows are there`);
  const settings = named(rest, 'Settings');
  check(
    newChat !== undefined && settings !== undefined && settings.box[1] >= newChat.box[3],
    `${route}: the foot's rows are one over the other`,
  );

  // The header's foot: where the first row's solid colour starts, at rest.
  const atRest = shot();
  const page = pixel(atRest, X, 5);
  let headerFoot = 0;
  for (let y = 120; y < 500; y++) {
    const [r, g, b] = pixel(atRest, X, y);
    if (b - page[2] > 60 && r - page[0] > 60) {
      headerFoot = y;
      break;
    }
  }
  check(headerFoot > 0, `${route}: the first row's colour starts at y=${headerFoot}`);

  // The list scrolled up: rows behind both bars, the fade at each edge.
  await scroll(450, 900);
  const mid = shot();
  writeFileSync(
    join(dir, `${route}-mid.png`),
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
  const block = pixel(mid, X, Math.round(mid.height / 2));
  const channel = [0, 1, 2].reduce(
    (best, i) => (Math.abs(block[i] - page[i]) > Math.abs(block[best] - page[best]) ? i : best),
    0,
  );
  const alpha = (image, y, from = page) =>
    (pixel(image, X, y)[channel] - from[channel]) / (block[channel] - from[channel]);
  // The page where the foot's fade ends: the bottom of the window (what the panel shows under the gesture bar), which can be another shade than the top's.
  const pageFoot = pixel(mid, X, mid.height - 3);
  check(
    Math.abs(block[channel] - pageFoot[channel]) > 80,
    `${route}: the rows and the page at the foot differ enough to read its fade (${block} on ${pageFoot})`,
  );
  check(
    Math.abs(block[channel] - page[channel]) > 80,
    `${route}: the rows and the page differ enough to read the fade (${block} on ${page})`,
  );
  // Measured at the header's foot: whole at it, clear one ramp above it, 10 to 90 % across 60 % of the ramp (a smoothstep).
  const above = (y0, y1, step) => {
    const list = [];
    for (let y = y0; y !== y1; y += step) list.push(alpha(mid, y));
    return list;
  };
  if (route === 'free') {
    check(
      alpha(mid, headerFoot + 4) > 0.97,
      `top: the rows are whole at the header's foot (alpha ${alpha(mid, headerFoot + 4).toFixed(2)})`,
    );
    check(
      alpha(mid, headerFoot - ramp - 4) < 0.03,
      `top: they are clear ${ramp} px above it (alpha ${alpha(mid, headerFoot - ramp - 4).toFixed(2)})`,
    );
    const profile = above(headerFoot - ramp, headerFoot + 1, 1);
    let steps = 0;
    for (let i = 1; i < profile.length; i++)
      steps = Math.max(steps, Math.abs(profile[i] - profile[i - 1]));
    const at = (level) => profile.findIndex((a) => a >= level);
    const width = at(0.9) - at(0.1);
    check(steps < 0.06, `top: the fade has no step (largest ${steps.toFixed(3)} per pixel)`);
    check(
      width >= ramp * 0.45 && width <= ramp * 0.75,
      `top: a smoothstep (10 to 90 % across ${width} px of ${ramp})`,
    );
    // Behind the header: the rows are drawn there (some pixel of the header's own band is not the page), though faded.
    let behind = 0;
    for (let y = headerFoot - ramp; y < headerFoot; y++) if (alpha(mid, y) > 0.1) behind++;
    check(behind > 20, `top: rows pass behind the header (${behind} px of its band show them)`);
  }
  const scrolled = nodes();
  const bar = named(scrolled, 'New chat');
  if (bar) {
    // The foot bar's top edge: the button's top less the bar's padding (md, 16 dp).
    const barTop = bar.box[1] - Math.round(16 * density);
    check(
      alpha(mid, barTop - 6, pageFoot) > 0.97,
      `bottom: the rows are whole at the foot bar's top edge (alpha ${alpha(mid, barTop - 6, pageFoot).toFixed(2)})`,
    );
    check(
      alpha(mid, barTop + ramp + 6, pageFoot) < 0.03,
      `bottom: they are clear ${ramp} px into the bar (alpha ${alpha(mid, barTop + ramp + 6, pageFoot).toFixed(2)})`,
    );
    const profile = [];
    for (let y = barTop; y <= barTop + ramp; y++) profile.push(alpha(mid, y, pageFoot));
    let steps = 0;
    for (let i = 1; i < profile.length; i++)
      steps = Math.max(steps, Math.abs(profile[i] - profile[i - 1]));
    const down = (level) => profile.findIndex((a) => a <= level);
    const width = down(0.1) - down(0.9);
    check(steps < 0.06, `bottom: the fade has no step (largest ${steps.toFixed(3)} per pixel)`);
    check(
      width >= ramp * 0.45 && width <= ramp * 0.75,
      `bottom: a smoothstep (90 to 10 % across ${width} px of ${ramp})`,
    );
  }

  // The end of the list: the last row rests above the foot.
  await scroll(6000, 150);
  await scroll(6000, 150);
  const end = nodes();
  const last = end.filter((n) => /^Chat \d+$/.test(n.text)).sort((a, b) => b.box[3] - a.box[3])[0];
  const foot = named(end, 'New chat');
  check(
    last?.text === 'Chat 29' && foot !== undefined && last.box[3] <= foot.box[1],
    `${route}: at the end the last row (${last?.text}, bottom ${last?.box[3]}) rests above the foot's first button (${foot?.box[1]})`,
  );
}

check(
  !adb('logcat', '-d', '-s', 'AndroidRuntime:E').includes('FATAL EXCEPTION'),
  'the app did not stop',
);
adb('shell', 'cmd', 'uimode', 'night', 'no');
if (process.argv.includes('--keep')) console.log(`kept in ${dir}`);
else rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
