#!/usr/bin/env node
// `Permissions.openSettings()` on a real emulator: the button of `tests/permissions-settings` opens the system's page of the app
// (Android's ACTION_APPLICATION_DETAILS_SETTINGS: the settings app is in front, on this app's package).
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/permissions-settings-device.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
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

const dir = mkdtempSync(join(tmpdir(), 'permissions-settings-'));
cpSync(join(here, '../tests/permissions-settings'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', 'so.bloom.permissionssettings');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.permissionssettings/.MainActivity');
await sleep(3500);

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/permissions-settings.xml');
  const xml = adb('shell', 'cat', '/sdcard/permissions-settings.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    const text = attr.text || attr['content-desc'] || '';
    if (box && text) out.push({ text, x: (+box[1] + +box[3]) / 2, y: (+box[2] + +box[4]) / 2 });
  }
  return out;
}
const focus = () =>
  adb('shell', 'dumpsys', 'window').match(/mCurrentFocus=Window\{[^}]*\}/)?.[0] ?? '';
check(focus().includes('so.bloom.permissionssettings'), `the app is in front (${focus()})`);
const button = nodes().find((n) => n.text === 'Open the settings');
check(Boolean(button), 'the button is there');
adb('shell', 'input', 'tap', String(Math.round(button.x)), String(Math.round(button.y)));
await sleep(2500);
const after = focus();
check(
  after.includes('com.android.settings') || after.includes('Settings'),
  `the system's settings are in front (${after})`,
);
const page =
  adb('shell', 'uiautomator', 'dump', '/sdcard/permissions-settings.xml') &&
  adb('shell', 'cat', '/sdcard/permissions-settings.xml');
check(
  page.includes('PermissionsSettings'),
  `it is this app's own page (it names PermissionsSettings)`,
);
adb('shell', 'am', 'force-stop', 'com.android.settings');
adb('shell', 'am', 'force-stop', 'so.bloom.permissionssettings');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
