#!/usr/bin/env node
// A NavigationStack's tab bar with `.tabBarStyle(.bare)`, on a real emulator: three glyphs and no labels, the tab in front on
// a plate in the accent, a tap changes the page, and dragging a finger across the bar floats the tab's name over it. Builds
// `tests/tab-bar-style`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/tab-bar-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and a device.
import { execFile, execFileSync, spawnSync } from 'node:child_process';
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

const dir = mkdtempSync(join(tmpdir(), 'tab-bar-'));
cpSync(join(here, '../tests/tab-bar-style'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', 'so.bloom.tabbar');
adb('logcat', '-c');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.tabbar/.MainActivity');
await sleep(3500);

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/tab-bar.xml');
  const xml = adb('shell', 'cat', '/sdcard/tab-bar.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (box)
      out.push({
        text: attr.text,
        desc: attr['content-desc'],
        selected: attr.selected === 'true',
        box: box.slice(1).map(Number),
      });
  }
  return out;
}
const tab = (name) => nodes().find((n) => n.desc === name);
const centre = (n) => [(n.box[0] + n.box[2]) / 2, (n.box[1] + n.box[3]) / 2];
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

// A page of the stack with an underlay: red under the status bar and the camera's cutout too (the stack's screen leaves their room clear
// around the content, not around the underlay).
{
  const top = decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
  const at = (x, y) => [...top.data.slice((y * top.width + x) * 4, (y * top.width + x) * 4 + 3)];
  const red = ([r, g, b]) => r > 150 && g < 70 && b < 80;
  check(
    red(at(Math.round(top.width * 0.7), 20)) && red(at(Math.round(top.width * 0.5), 20)),
    "a stack page's underlay is drawn under the status bar and the camera's cutout",
  );
}
const all = nodes();
check(
  ['Alia', 'Gemies', 'Activity'].every((name) => all.some((n) => n.desc === name)),
  'the bar has its three tabs',
);
check(
  !all.some((n) => ['Alia', 'Gemies', 'Activity'].includes(n.text)),
  'the bare bar draws no labels',
);
check(tab('Alia')?.selected === true, 'the first tab is the one in front');
const [gx, gy] = centre(tab('Gemies'));
adb('shell', 'input', 'tap', String(Math.round(gx)), String(Math.round(gy)));
await sleep(900);
check(
  Boolean(nodes().find((n) => n.text === 'Gemies page')) && tab('Gemies')?.selected === true,
  'a tap on a tab shows its page',
);

// A finger held down on the bar, across it: the tab's name floats over the bar (a dark chip with the name above the rail).
const bar = tab('Activity');
const [ax, ay] = centre(bar);
const drag = execFile(adbPath, [
  '-s',
  serial,
  'shell',
  'input',
  'swipe',
  String(Math.round(gx)),
  String(Math.round(gy)),
  String(Math.round(ax)),
  String(Math.round(ay)),
  '4000',
]);
await sleep(2500);
const shot = decode(
  execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
);
const dark = ([r, g, b]) => r + g + b < 200;
const pixel = (x, y) => [
  ...shot.data.slice((y * shot.width + x) * 4, (y * shot.width + x) * 4 + 3),
];
// The chip is centred over the tab the finger is on, above the bar's top.
let chip = false;
for (let x = Math.round(ax) - 40; x <= Math.round(ax) + 40; x += 8) {
  for (let y = bar.box[1] - 90; y < bar.box[1] - 10; y += 6) if (dark(pixel(x, y))) chip = true;
}
check(chip, 'dragging across the bar floats the name of the tab under the finger over it');
await new Promise((done) => drag.on('exit', done));
await sleep(800);
check(tab('Activity')?.selected === true, 'letting go chooses the tab under the finger');
check(
  !adb('logcat', '-d', '-s', 'AndroidRuntime:E').includes('FATAL EXCEPTION'),
  'the app did not stop',
);
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
