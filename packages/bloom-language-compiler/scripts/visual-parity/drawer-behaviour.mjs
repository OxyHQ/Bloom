#!/usr/bin/env node
// What the reveal drawer does, on a device: the menu button opens it and the card slides about 70 % of the width,
// Back closes it, a drag from the system's Back strip does not open it (and leaves the app to the system), and a
// drag just inside that strip does. Uses the app `parity.mjs` builds (the `drawer-reveal` case).
//
//   ANDROID_SERIAL=emulator-5570 node scripts/visual-parity/drawer-behaviour.mjs [--apk path]
import { execFileSync } from 'node:child_process';
import { decode } from './png.mjs';

const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const apkAt = process.argv.indexOf('--apk');
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 28 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const SCALE = 420 / 160;
const PACKAGE = 'so.bloom.parity';

/** The x of the page card's left edge in a row below the header (the first change from the menu's colour), or -1. */
function cardEdge() {
  const shot = decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
  const y = Math.round(shot.height * 0.5);
  const at = (x) => [0, 1, 2].map((c) => shot.data[(y * shot.width + x) * 4 + c]).join();
  const first = at(0);
  for (let x = 1; x < shot.width; x++) if (at(x) !== first) return x;
  return -1;
}
const open = async () => {
  adb('shell', 'am', 'force-stop', PACKAGE);
  adb(
    'shell',
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    'parity://drawer-reveal',
    PACKAGE,
  );
  await sleep(3500);
};
const resumed = () =>
  adb('shell', 'dumpsys', 'activity', 'activities').includes(
    `topResumedActivity=ActivityRecord{`,
  ) &&
  /topResumedActivity=[^\n]*so\.bloom\.parity/.test(
    adb('shell', 'dumpsys', 'activity', 'activities'),
  );
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

if (apkAt !== -1) adb('install', '-r', process.argv[apkAt + 1]);
const old = adb('shell', 'wm', 'size').trim();
try {
  adb('shell', 'wm', 'density', '420');
  adb('shell', 'wm', 'size', '1024x2404');
  await sleep(1500);
  const top = 125;
  const dp = (v) => String(Math.round(v * SCALE));

  await open();
  check(cardEdge() === -1, 'closed: the page covers the screen');
  adb('shell', 'input', 'tap', dp(33), String(Math.round(41 * SCALE) + top));
  await sleep(1500);
  const edge = cardEdge();
  check(
    Math.abs(edge / SCALE - 272) < 8,
    `the menu button opens it: the card is at ${(edge / SCALE).toFixed(0)} dp (272 expected)`,
  );
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  await sleep(1500);
  check(cardEdge() === -1 && resumed(), 'Back closes it and the app stays');

  await open();
  adb('shell', 'input', 'swipe', dp(3), '1200', dp(200), '1200', '250');
  await sleep(1200);
  check(cardEdge() === -1, 'a drag from the system Back strip does not open it');

  await open();
  adb('shell', 'input', 'swipe', dp(40), '1200', dp(300), '1200', '250');
  await sleep(1500);
  check(cardEdge() > 0, 'a drag just inside the strip opens it');
} finally {
  adb('shell', 'wm', 'size', 'reset');
  adb('shell', 'wm', 'density', 'reset');
  void old;
}
process.exit(failures.length ? 1 : 0);
