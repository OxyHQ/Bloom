#!/usr/bin/env node
// `.restorationKey(…)` on a real emulator: a keyed `ScrollArea` and a keyed `VirtualList` come back where they were after the screen goes to
// a profile and Back, and after the system destroys the activity while the app is in the background (the process kept: "Don't keep
// activities"). The offset is read from the accessibility tree: the first line (or row) in view. Builds `tests/scroll-restoration`.
//
//   ANDROID_SERIAL=emulator-5640 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/scroll-restoration-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and a device (an emulator of your own, never a phone in use).
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const PACKAGE = 'so.bloom.scrolls';

if (!process.env.APK) {
  const dir = mkdtempSync(join(tmpdir(), 'scroll-restoration-'));
  cpSync(join(here, '../tests/scroll-restoration'), dir, { recursive: true });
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
  process.env.APK = join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk');
}
adb('install', '-r', process.env.APK);

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

/** The accessibility tree's nodes: their text (or description) and the middle of their bounds. */
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/scrolls.xml');
  const xml = adb('shell', 'cat', '/sdcard/scrolls.xml');
  const out = [];
  for (const match of xml.matchAll(/<node [^>]*>/g)) {
    const text =
      match[0].match(/ text="([^"]*)"/)?.[1] || match[0].match(/content-desc="([^"]*)"/)?.[1];
    const b = match[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (!text || !b) continue;
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    out.push({
      text,
      x: Math.round((x1 + x2) / 2),
      y: Math.round((y1 + y2) / 2),
      top: y1,
      bottom: y2,
    });
  }
  return out;
}

/**
 * The lowest number among the `<prefix> N` texts in view (below the top toolbar, above the bottom one), or `null`. A scroll draws every
 * line, those scrolled out of view included, with bounds outside the screen.
 */
const firstVisible = (prefix) => {
  const found = nodes()
    .filter((n) => n.top >= 300 && n.bottom <= 2150)
    .map((n) => n.text.match(new RegExp(`^${prefix} (\\d+)$`))?.[1])
    .filter((n) => n !== undefined)
    .map(Number);
  return found.length ? Math.min(...found) : null;
};
const tapText = (text) => {
  const node = nodes().find((n) => n.text === text);
  if (!node) throw new Error(`no "${text}" on screen`);
  adb('shell', 'input', 'tap', String(node.x), String(node.y));
};
const swipeUp = (distance = 900) =>
  adb('shell', 'input', 'swipe', '540', '1700', '540', String(1700 - distance), '350');
const swipeDown = (distance = 900) =>
  adb('shell', 'input', 'swipe', '540', '700', '540', String(700 + distance), '350');
const launch = () => {
  adb('shell', 'am', 'force-stop', PACKAGE);
  adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`);
};
const waitFor = async (what, read, ms = 8000) => {
  const start = Date.now();
  let at = read();
  while (Date.now() - start < ms && !what(at)) {
    await sleep(300);
    at = read();
  }
  return at;
};

launch();
await sleep(4000);

// --- The feed: a keyed ScrollArea. Scroll down, go to the profile, Back.
const feedTop = await waitFor(
  (v) => v !== null,
  () => firstVisible('Line'),
);
check(feedTop === 0, `the feed starts at its first line (${feedTop})`);
for (let i = 0; i < 4; i += 1) swipeUp();
await sleep(1200);
const feedAt = firstVisible('Line');
check(feedAt !== null && feedAt > 5, `the feed scrolled (first line in view: ${feedAt})`);
tapText('Go pepe');
await waitFor(
  (v) => v,
  () => nodes().some((n) => n.text === 'Profile pepe'),
);
check(
  nodes().some((n) => n.text === 'Profile pepe'),
  'the profile is in front',
);
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1500);
const feedBack = await waitFor(
  (v) => v !== null,
  () => firstVisible('Line'),
);
check(feedBack === feedAt, `Back puts the feed where it was (${feedBack} vs ${feedAt})`);

// --- The activity destroyed in the background: the offset is saved with the screen and comes back.
adb('shell', 'settings', 'put', 'global', 'always_finish_activities', '1');
try {
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
  await sleep(1500);
  adb('shell', 'am', 'start', '-n', `${PACKAGE}/.MainActivity`);
  await sleep(3000);
  const restored = await waitFor(
    (v) => v !== null,
    () => firstVisible('Line'),
  );
  check(
    restored === feedAt,
    `the feed comes back after the activity was destroyed (${restored} vs ${feedAt})`,
  );
} finally {
  adb('shell', 'settings', 'put', 'global', 'always_finish_activities', '0');
}

// --- The rows: a keyed VirtualList on its own screen.
for (let i = 0; i < 6; i += 1) swipeDown(1200);
await sleep(800);
tapText('Open rows');
await waitFor(
  (v) => v !== null,
  () => firstVisible('Row'),
);
for (let i = 0; i < 4; i += 1) swipeUp();
await sleep(1200);
const rowsAt = firstVisible('Row');
check(rowsAt !== null && rowsAt > 5, `the list scrolled (first row in view: ${rowsAt})`);
tapText('Go pepe');
await waitFor(
  (v) => v,
  () => nodes().some((n) => n.text === 'Profile pepe'),
);
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1500);
const rowsBack = await waitFor(
  (v) => v !== null,
  () => firstVisible('Row'),
);
check(rowsBack === rowsAt, `Back puts the list where it was (${rowsBack} vs ${rowsAt})`);

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
