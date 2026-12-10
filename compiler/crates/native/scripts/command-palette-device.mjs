#!/usr/bin/env node
// `.keyboardShortcut(…)` on a real emulator, from a physical keyboard's keys (`adb shell input keycombination`): Ctrl+/ and Ctrl+, press
// their buttons, a bare `j` is a shortcut too, a disabled view takes none, and in a text field the field keeps its keys (`j` is typed)
// unless the shortcut says `.textFields` (Ctrl+K and Ctrl+G still press). The twin of the shortcut checks of
// `crates/bloomc/scripts/command-palette-chrome.mjs`. Builds `tests/command-palette` (its `App.bloom`: the palette itself is not drawn on
// Kotlin yet, so Ctrl+K sets `last` there).
//
//   ANDROID_SERIAL=emulator-5640 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/command-palette-device.mjs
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
const PACKAGE = 'so.bloom.palette';

if (!process.env.APK) {
  const dir = mkdtempSync(join(tmpdir(), 'command-palette-'));
  cpSync(join(here, '../tests/command-palette'), dir, { recursive: true });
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

function texts() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/palette.xml');
  const xml = adb('shell', 'cat', '/sdcard/palette.xml');
  const out = [];
  for (const match of xml.matchAll(/<node [^>]*>/g)) {
    const text = match[0].match(/ text="([^"]*)"/)?.[1];
    const b = match[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (text !== undefined && b) {
      const [x1, y1, x2, y2] = b.slice(1).map(Number);
      out.push({ text, x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2) });
    }
  }
  return out;
}
const read = (label) =>
  texts()
    .find((t) => t.text.startsWith(`${label} `))
    ?.text.slice(label.length + 1);
const combo = (...keys) => adb('shell', 'input', 'keycombination', ...keys);
const key = (code) => adb('shell', 'input', 'keyevent', code);

adb('shell', 'am', 'force-stop', PACKAGE);
adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`);
await sleep(4000);

check(
  read('count') === '0' && read('last') === 'none',
  `the page starts at count 0, last none (${read('count')}, ${read('last')})`,
);
combo('KEYCODE_CTRL_LEFT', 'KEYCODE_SLASH');
await sleep(500);
check(read('count') === '1', 'Ctrl+/ presses its button');
combo('KEYCODE_CTRL_LEFT', 'KEYCODE_COMMA');
await sleep(500);
check(read('last') === 'settings', 'Ctrl+, presses its button');
combo('KEYCODE_CTRL_LEFT', 'KEYCODE_SHIFT_LEFT', 'KEYCODE_SLASH');
await sleep(500);
check(read('count') === '1', 'a shortcut is held exactly (an extra Shift is another key)');
key('KEYCODE_J');
await sleep(500);
check(read('last') === 'j', 'a bare key is a shortcut too');
combo('KEYCODE_CTRL_LEFT', 'KEYCODE_O');
await sleep(500);
check(read('last') === 'j', 'a disabled view takes no shortcut');
// (`.command` is Ctrl or Meta in the runtime; the emulator's system takes Meta+, itself, so only Ctrl is driven here.)
combo('KEYCODE_CTRL_LEFT', 'KEYCODE_COMMA');
await sleep(500);
check(read('last') === 'settings', 'Ctrl+, presses its button again');

// A text field keeps its keys.
const field = texts().find((t) => t.text === 'Type here');
adb('shell', 'input', 'tap', String(field?.x ?? 540), String(field?.y ?? 700));
await sleep(900);
key('KEYCODE_J');
await sleep(500);
check(read('last') === 'settings', "a bare key typed in a field is the field's, not a shortcut");
combo('KEYCODE_CTRL_LEFT', 'KEYCODE_SLASH');
await sleep(500);
check(read('count') === '1', 'a shortcut does not fire in a field unless it says so');
combo('KEYCODE_CTRL_LEFT', 'KEYCODE_K');
await sleep(500);
check(read('last') === 'commands', 'Ctrl+K fires from a field (.textFields)');
combo('KEYCODE_CTRL_LEFT', 'KEYCODE_G');
await sleep(500);
check(read('last') === 'global', 'Ctrl+G, global and .textFields, fires from a field');

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
