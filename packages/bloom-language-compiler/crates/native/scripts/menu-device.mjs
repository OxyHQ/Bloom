#!/usr/bin/env node
// A menu and a select open where their control is, on a real emulator: a glass panel under the control (no handle, no
// bottom sheet), Back closes it, a row chooses and closes it. Builds `tests/menu-device`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/menu-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and a device.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const adb = (...argv) => execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const dir = mkdtempSync(join(tmpdir(), 'menu-device-'));
cpSync(join(here, '../tests/menu-device'), dir, { recursive: true });
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};
run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
run(process.env.GRADLE ?? 'gradle', ['--offline', ':app:assembleDebug', '--console=plain', '-q'], join(dir, '.bloom/native/android'));
adb('install', '-r', join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'));
adb('shell', 'am', 'force-stop', 'so.bloom.menus');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.menus/.MainActivity');
await sleep(3500);

/** The screen's nodes: text and bounds. */
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/menu-device.xml');
  const xml = adb('shell', 'cat', '/sdcard/menu-device.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
    const text = attr.text || attr['content-desc'];
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (text && box) out.push({ text, checked: attr.checked === 'true', x: (+box[1] + +box[3]) / 2, y: (+box[2] + +box[4]) / 2 });
  }
  return out;
}
const find = (text) => nodes().find((n) => n.text === text || n.text.startsWith(text));
const tap = (n) => adb('shell', 'input', 'tap', String(Math.round(n.x)), String(Math.round(n.y)));
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

// The menu.
const trigger = find('Open menu');
tap(trigger);
await sleep(1200);
const poll = find('Poll');
check(Boolean(poll), 'the menu opens its rows');
check(Boolean(poll) && Boolean(trigger) && poll.y > trigger.y && poll.y - trigger.y < 600, 'the rows are beside the control, not at the foot of a sheet');
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1200);
check(!find('Poll'), 'Back closes the menu and the app stays');
tap(find('Open menu'));
await sleep(1200);
tap(find('Contact'));
await sleep(1200);
check(Boolean(find('Picked: Contact')) && !find('Poll'), 'a row chooses and closes the menu');

// A submenu: its row opens its own rows in place of the menu's, Back returns to the menu, a row chooses and closes everything.
tap(find('Open menu'));
await sleep(1200);
tap(find('Share'));
await sleep(1200);
check(Boolean(find('Email')) && Boolean(find('Link')), 'a submenu row opens its own rows');
check(!find('Poll'), 'the submenu is in place of the menu');
tap(find('Email'));
await sleep(1200);
check(Boolean(find('Picked: Email')) && !find('Email') && !find('Share'), 'a submenu row chooses and closes the whole menu');

// `.menuStyle(.sheet)`: the bottom sheet, by name.
tap(find('Open sheet'));
await sleep(1500);
const row = find('Sheet row');
check(Boolean(row) && row.y > 1500, '`.menuStyle(.sheet)` opens the bottom sheet (its row is at the foot of the window)');
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1500);
check(!find('Sheet row'), 'Back closes the sheet');

// The select.
tap(find('Language'));
await sleep(1200);
check(Boolean(find('English')) && Boolean(find('Français')), 'the select opens its choices under the control');
check(find('Español')?.checked === true && find('English')?.checked === false, 'the current choice is the one checked');
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1200);
check(!find('English'), 'Back closes the select');
tap(find('Language'));
await sleep(1200);
tap(find('English'));
await sleep(1200);
check(Boolean(find('Language is en')) && !find('Français'), 'a choice is made and the select closes');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
