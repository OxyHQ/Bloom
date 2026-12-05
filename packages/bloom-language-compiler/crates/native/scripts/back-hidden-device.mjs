#!/usr/bin/env node
// `.navigationBarBackButtonHidden(true)` on the root of a pushed screen that draws a top toolbar of its own (`tests/back-hidden`, the shape of the
// app's read-only exchange screen: `AiChatShell` + `NavigationStack` + the screen's root with the modifier + the toolbar inside it with its back
// arrow in `toolbarLeading`): ONE back arrow, the screen's own. A pushed screen that does not hide it keeps the stack's, once.
//
//   ANDROID_SERIAL=emulator-5608 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/back-hidden-device.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const PACKAGE = 'so.bloom.backhidden';

const dir = mkdtempSync(join(tmpdir(), 'back-hidden-'));
cpSync(join(here, '../tests/back-hidden'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', PACKAGE);
adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`);
await sleep(3000);

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/back-hidden.xml');
  const xml = adb('shell', 'cat', '/sdcard/back-hidden.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (box)
      out.push({ text: attr.text || attr['content-desc'] || '', box: box.slice(1).map(Number) });
  }
  return out;
}
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const tap = async (label) => {
  const n = nodes().find((x) => x.text === label);
  if (!n) throw new Error(`no ${label}`);
  adb(
    'shell',
    'input',
    'tap',
    String(Math.round((n.box[0] + n.box[2]) / 2)),
    String(Math.round((n.box[1] + n.box[3]) / 2)),
  );
  await sleep(900);
};
const shot = (name) => {
  if (!shots) return;
  const png = execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], {
    maxBuffer: 1 << 26,
  });
  writeFileSync(join(shots, `back-hidden-${name}.png`), png);
};
const count = (label) => nodes().filter((n) => n.text === label).length;

await tap('open');
shot('exchange');
const all = nodes();
check(
  all.some((n) => n.text === 'Exchange'),
  'the exchange screen is up (its title is drawn)',
);
check(count('own-back') === 1, `the screen's own back arrow is drawn once (${count('own-back')})`);
check(count('Back') === 0, `the stack's back is not drawn over it (${count('Back')} named Back)`);
await tap('own-back');
check(
  nodes().some((n) => n.text === 'open'),
  "the screen's own back arrow returns to the home page",
);
await tap('open-plain');
shot('plain');
check(
  count('Back') === 1,
  `a pushed screen that does not hide it keeps the stack's back, once (${count('Back')})`,
);
await tap('Back');
check(
  nodes().some((n) => n.text === 'open'),
  "the stack's back returns to the home page",
);
adb('shell', 'am', 'force-stop', PACKAGE);
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
