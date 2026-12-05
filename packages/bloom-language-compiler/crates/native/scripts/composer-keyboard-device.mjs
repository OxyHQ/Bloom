#!/usr/bin/env node
// A composer in the bottom toolbar of a tab page rides the keyboard, on a real emulator: the keyboard raises it, and when the keyboard goes
// it comes to rest above the app's tab bar again. Builds `tests/composer-keyboard`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/composer-keyboard-device.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'composer-keyboard-'));
cpSync(join(here, '../tests/composer-keyboard'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', 'so.bloom.composerkeyboard');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.composerkeyboard/.MainActivity');
await sleep(3500);

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/composer-keyboard.xml');
  const xml = adb('shell', 'cat', '/sdcard/composer-keyboard.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    const text = attr.text || attr['content-desc'] || '';
    if (box && text) out.push({ text, box: box.slice(1).map(Number) });
  }
  return out;
}
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

try {
  const rest = nodes();
  const mic = rest.find((n) => n.text === 'Dictate');
  const tab = rest.find((n) => n.text.startsWith('Alia') || n.text.startsWith('Gemies'));
  check(Boolean(mic && tab), 'the composer and the tab bar are on screen');
  const restFoot = mic.box[3];
  check(
    restFoot <= tab.box[1] + 4,
    `at rest the composer (foot ${restFoot}) is above the tab bar (top ${tab.box[1]})`,
  );

  // Focus: the keyboard rises, the composer rides it.
  adb('shell', 'input', 'tap', '300', String(Math.round((mic.box[1] + mic.box[3]) / 2)));
  await sleep(2500);
  const typed = nodes().find((n) => n.text === 'Dictate');
  check(
    Boolean(typed) && typed.box[3] < restFoot - 100,
    `the keyboard raises the composer (foot ${typed?.box[3]}, from ${restFoot})`,
  );

  // Go: the keyboard leaves and the composer comes to rest above the tab bar again (the end state; the frames between are in the
  // recording described in docs/native-gaps-2026-12-04.md: a dump of the screen waits for it to be idle, so it cannot sample them).
  adb('shell', 'input', 'keyevent', '4');
  await sleep(2500);
  const settled = nodes().find((n) => n.text === 'Dictate');
  check(
    Boolean(settled) && Math.abs(settled.box[3] - restFoot) <= 3,
    `it comes to rest above the tab bar again (foot ${settled?.box[3]} against ${restFoot})`,
  );
  check(
    Boolean(settled) && settled.box[3] <= tab.box[1] + 4,
    `and clear of the tab bar (top ${tab.box[1]})`,
  );
} finally {
  adb('shell', 'am', 'force-stop', 'so.bloom.composerkeyboard');
}
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
