#!/usr/bin/env node
// A glass circle button at any size, on a real emulator: `.size(.xl)` (56 dp, the control scale's rung above `lg`), and a `.frame(width: 56, height: 56)` or
// `64` on a `lg` (44) circle, as a plain `Button` and as the trigger of a `Menu`. The glass is a circle whatever box it is given: its radius is half the
// smaller side, not the rung's. Builds `tests/circle-buttons` (a red page, so the glass's silhouette is read by pixel), finds each button by its
// accessibility name, and fits a circle to its edge: the size is the box's (in px at the screen's density) and no row of the edge is more than 1 px off
// the circle's.
//
//   ANDROID_SERIAL=emulator-5598 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/circle-buttons-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and an emulator (never a phone in use).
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

const dir = mkdtempSync(join(tmpdir(), 'circle-buttons-'));
cpSync(join(here, '../tests/circle-buttons'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', 'so.bloom.circles');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.circles/.MainActivity');
await sleep(4000);

const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const nodes = () => {
  adb('shell', 'uiautomator', 'dump', '/sdcard/circles.xml');
  const out = [];
  for (const m of adb('shell', 'cat', '/sdcard/circles.xml').matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (box) out.push({ desc: attr['content-desc'], box: box.slice(1).map(Number) });
  }
  return out;
};
const shot = decode(
  execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
);
const px = (x, y) => {
  const k = (y * shot.width + x) * 4;
  return [shot.data[k], shot.data[k + 1], shot.data[k + 2]];
};
const page = px(5, 700);
const differs = ([r, g, b]) =>
  Math.abs(r - page[0]) + Math.abs(g - page[1]) + Math.abs(b - page[2]) > 45;

const list = nodes();
for (const [name, dp] of [
  ['lg44', 44],
  ['frame56', 56],
  ['xl56', 56],
  ['frame64', 64],
  ['menu56', 56],
  ['menu64', 64],
]) {
  const node = list.find((n) => n.desc === name);
  if (!node) {
    check(false, `${name}: the button is on the screen`);
    continue;
  }
  const [bx0, by0, bx1, by1] = node.box;
  const pad = 14;
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let y = by0 - pad; y < by1 + pad; y++)
    for (let x = bx0 - pad; x < bx1 + pad; x++)
      if (differs(px(x, y))) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const want = dp * density;
  check(
    Math.abs(w - want) <= 3 && Math.abs(h - want) <= 3,
    `${name}: ${dp} dp is ${Math.round(want)} px across and the glass is ${w} x ${h}`,
  );
  // The edge: the left-most glass pixel of each row against the circle's, over the rows that are not the top and bottom caps.
  const r = Math.min(w, h) / 2;
  const cx = x0 + w / 2;
  const cy = y0 + h / 2;
  let worst = 0;
  for (let y = Math.ceil(y0 + r * 0.25); y <= Math.floor(y1 - r * 0.25); y++) {
    let left = -1;
    for (let x = x0 - 2; x <= x1; x++)
      if (differs(px(x, y))) {
        left = x;
        break;
      }
    const dy = y + 0.5 - cy;
    const edge = cx - Math.sqrt(Math.max(0, r * r - dy * dy));
    worst = Math.max(worst, Math.abs(left - edge));
  }
  check(
    worst <= 1.5,
    `${name}: the edge is a circle (no row of it is more than ${worst.toFixed(1)} px off, 1.5 allowed)`,
  );
}
// The glyph inside the circle: the control size's (20 dp at `lg`, 24 at `xl`, the table of docs/control-sizing.mdx and of the DOM, whose icon box is the same in a
// 44 and a 56 button) and, when the icon says its own size (`.size(.xl)`, 28; `.size(.sm)`, 16), that one, whatever the button is. The phone glyph's ink is
// 0.745 of its 24-unit box; the box is read from the ink and held to the table within 1 dp.
const ink = ({ box }) => {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  const pad = Math.round(6 * density);
  for (let y = box[1] + pad; y < box[3] - pad; y++)
    for (let x = box[0] + pad; x < box[2] - pad; x++) {
      const [r, g, b] = px(x, y);
      // The ink is the foreground, far lighter than the glass (about 280 of 765) and the red page (300).
      if (r + g + b > 560) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  return Math.max(x1 - x0 + 1, y1 - y0 + 1);
};
for (const [name, want] of [
  ['lg44', 20],
  ['frame56', 20],
  ['xl56', 24],
  ['frame64', 24],
  ['own28', 28],
  ['own16', 16],
  ['viaView', 24],
  ['viaViews', 24],
  ['explicit', 24],
]) {
  const node = list.find((n) => n.desc === name);
  if (!node) {
    check(false, `${name}: the glyph's button is on the screen`);
    continue;
  }
  const box = ink(node) / 0.745 / density;
  check(
    Math.abs(box - want) <= 1,
    `${name}: its glyph is ${want} dp (the ink reads ${box.toFixed(1)} dp)`,
  );
}
check(
  !adb('logcat', '-d', '-s', 'AndroidRuntime:E').includes('FATAL EXCEPTION'),
  'the app did not stop',
);
adb('shell', 'cmd', 'uimode', 'night', 'no');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
