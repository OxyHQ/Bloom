#!/usr/bin/env node
// The nodes the Gemies app found missing in the Kotlin backend (Checkbox, ContextMenu, underlay, glyphs), on a real emulator.
// Builds `tests/host-nodes`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/host-nodes-device.mjs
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
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const dir = mkdtempSync(join(tmpdir(), 'host-nodes-'));
cpSync(join(here, '../tests/host-nodes'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', 'so.bloom.hostnodes');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.hostnodes/.MainActivity');
await sleep(3500);

/** The screen's nodes: text and bounds. */
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/host-nodes.xml');
  const xml = adb('shell', 'cat', '/sdcard/host-nodes.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const text = attr.text || attr['content-desc'] || '';
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (box)
      out.push({
        box: box.slice(1).map(Number),
        text,
        clickable: attr.clickable === 'true',
        checkable: attr.checkable === 'true',
        checked: attr.checked === 'true',
        x: (+box[1] + +box[3]) / 2,
        y: (+box[2] + +box[4]) / 2,
      });
  }
  return out;
}
const find = (text) => nodes().find((n) => n.text && (n.text === text || n.text.startsWith(text)));
const tap = (n) => adb('shell', 'input', 'tap', String(Math.round(n.x)), String(Math.round(n.y)));
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

// A checkbox: a control that is checked or not, named by its label, toggled by a tap on its box or its words.
const agree = () => nodes().find((n) => n.checkable && n.text === 'I agree');
check(
  Boolean(agree()) && agree().checked === false,
  'a checkbox is a checkable control, not checked at first',
);
tap(agree());
await sleep(500);
check(
  agree()?.checked === true && Boolean(find('Agreed')),
  'a tap checks it and its binding changes',
);
tap(agree());
await sleep(500);
check(agree()?.checked === false && Boolean(find('Not agreed')), 'a second tap unchecks it');
const some = nodes().find((n) => n.checkable && n.text === 'Some');
check(Boolean(some), 'an indeterminate checkbox is a checkbox too');
const fixed = nodes().filter((n) => n.checkable && !n.text);
tap(fixed[0] ?? agree());
await sleep(400);
check(
  nodes().filter((n) => n.checkable && !n.text).length === fixed.length,
  'a read-only checkbox takes no press',
);
// A context menu: a tap on its view opens nothing, a long press opens its rows beside it, a row runs and closes it, Back closes it.
const press = find('Press and hold');
tap(press);
await sleep(900);
check(
  !find('Copy') && Boolean(find('Held: Tapped')),
  "a tap on a context menu view opens nothing, and is the view's own press",
);
const [px, py] = [Math.round(press.x), Math.round(press.y)];
adb('shell', 'input', 'swipe', String(px), String(py), String(px), String(py), '900');
await sleep(1300);
check(Boolean(find('Copy')) && Boolean(find('Reply')), 'a long press opens its rows');
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1200);
check(!find('Copy'), 'Back closes it');
adb('shell', 'input', 'swipe', String(px), String(py), String(px), String(py), '900');
await sleep(1300);
tap(find('Reply'));
await sleep(1200);
check(Boolean(find('Held: Reply')) && !find('Copy'), 'a row of a context menu runs and closes it');

// `.underlay(view)`: a layer behind the whole screen, under the top toolbar too (a screenshot's pixel in the toolbar's band and
// one in the content are the underlay's red), and read as a picture: it is in no accessibility tree.
const shot = decode(
  execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
);
const pixel = (x, y) => [
  ...shot.data.slice((y * shot.width + x) * 4, (y * shot.width + x) * 4 + 3),
];
const red = ([r, g, b]) => r > 150 && g < 70 && b < 80;
const band = (Number(adb('shell', 'wm', 'size').match(/(\d+)x(\d+)/)[1]) / 1080) * 250;
check(
  red(pixel(Math.round(shot.width * 0.7), Math.round(band))),
  "the underlay is behind the top toolbar's band",
);
check(
  red(pixel(Math.round(shot.width * 0.7), Math.round(shot.height * 0.7))),
  'the underlay is behind the content',
);
// Under the status bar and the display cutout: the activity draws edge to edge, and the screen's underlay is across the whole window.
check(
  red(pixel(Math.round(shot.width * 0.7), 20)) && red(pixel(Math.round(shot.width * 0.5), 20)),
  "the underlay is drawn under the status bar and the camera's cutout",
);
// A sheet: a round icon-only button (`.corner(.full)`) opens it; `.bleed()`, `.dragIndicator(.hidden)`, `.presentationCornerRadius(40)`
// and `.presentationBackground(.card)` make it a panel across the whole width, to the edges, with only its top corners
// round, no handle and a fill of its own.
const opener = find('Open the sheet');
check(
  Boolean(opener) &&
    Math.abs(opener.box?.[2] - opener.box?.[0] - (opener.box?.[3] - opener.box?.[1])) <= 2,
  'an icon-only button is as wide as it is high',
);
tap(opener);
await sleep(2200);
const panel = decode(
  execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
);
const pn = (x, y) => [
  ...panel.data.slice((y * panel.width + x) * 4, (y * panel.width + x) * 4 + 3),
];
const bright = ([r, g, b]) => r + g + b > 650;
let top = 0;
for (let y = Math.round(panel.height * 0.3); y < panel.height; y++)
  if (bright(pn(Math.round(panel.width / 2), y))) {
    top = y;
    break;
  }
check(
  top > 0 && bright(pn(2, panel.height - 400)) && bright(pn(panel.width - 3, panel.height - 400)),
  'the sheet runs from edge to edge',
);
check(
  top > 0 && !bright(pn(2, top + 3)) && !bright(pn(panel.width - 3, top + 3)),
  "the sheet's top corners are round",
);
check(
  top > 0 &&
    bright(pn(Math.round(panel.width / 2), top + 3)) &&
    pn(Math.round(panel.width / 2), top + 20).every(
      (v, i) => Math.abs(v - pn(Math.round(panel.width / 2), top + 120)[i]) <= 2,
    ),
  'the sheet draws no handle and has one fill',
);
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
