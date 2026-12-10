#!/usr/bin/env node
// A route with an address of its own, on a real emulator (`tests/route-override`): `@route("/@:handle")` above a case. Each link is opened by an `ACTION_VIEW`
// intent, as the system opens one (the app's scheme `gemies://`, and its verified web host `https://gemies.ai/`): `/@pepe` is the case `gemie(handle: "pepe")` in
// the scheme's authority (`gemies://@pepe`), in the path (`https://gemies.ai/@pepe`) and written `%40pepe`; a static route (`settings`, `agents/new`) wins over a
// value in its place, `/:slug` takes what nothing else does, a value that does not read (`/agents/seven`, `/plans/gold`) opens nothing, and Back from a deep link goes to the
// root. `href` writes the address with its `@`.
//
//   ANDROID_SERIAL=emulator-5604 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/route-override-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and an emulator (never a phone in use).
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

const dir = mkdtempSync(join(tmpdir(), 'route-override-'));
cpSync(join(here, '../tests/route-override'), dir, { recursive: true });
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

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const texts = () => {
  adb('shell', 'uiautomator', 'dump', '/sdcard/routes.xml');
  return [...adb('shell', 'cat', '/sdcard/routes.xml').matchAll(/ text="([^"]*)"/g)].map(
    (m) => m[1],
  );
};
const open = async (uri, { warm = false } = {}) => {
  if (!warm) adb('shell', 'am', 'force-stop', 'so.bloom.routes');
  adb(
    'shell',
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    uri,
    'so.bloom.routes',
  );
  await sleep(2500);
  return texts();
};
const title = (list) => list.find((t) => t !== '' && !t.startsWith('href') && t !== 'next') ?? '';

for (const [uri, want] of [
  ['gemies://@pepe', 'gemie pepe'],
  ['gemies://@pepe/details', 'details pepe'],
  ['gemies://%40pepe', 'gemie pepe'],
  ['gemies://@john.doe', 'gemie john.doe'],
  ['https://gemies.ai/@pepe', 'gemie pepe'],
  ['https://gemies.ai/@pepe/details', 'details pepe'],
  ['https://gemies.ai/%40pepe', 'gemie pepe'],
  ['https://gemies.ai/@john.doe', 'gemie john.doe'],
  ['gemies://settings', 'settings'],
  ['gemies://agents/new', 'agent new'],
  ['gemies://agents/7', 'agent 7'],
  ['gemies://c/42', 'c 42'],
  ['gemies://plans/pro', 'plan pro'],
  ['gemies://search', 'search -'],
  ['gemies://search/cats', 'search cats'],
  // A static route beats the bare value that would take it; the bare value takes the rest.
  ['gemies://whatever', 'slug whatever'],
  ['https://gemies.ai/whatever', 'slug whatever'],
  // A value that does not read opens nothing: the app stays at its root.
  ['gemies://agents/seven', 'home'],
  ['gemies://plans/gold', 'home'],
]) {
  const got = title(await open(uri));
  check(got === want, `${uri} opens "${want}" (it shows "${got}")`);
}

// Back from a deep link is the root; a link while the app runs is opened over the screen in front.
let list = await open('gemies://@pepe/details');
check(title(list) === 'details pepe', "a deep link to a gemie's page opens it");
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1200);
check(title(texts()) === 'home', 'Back from it goes to the root');
list = await open('gemies://@mira', { warm: true });
check(title(list) === 'gemie mira', 'a link while the app runs opens its route');
list = await open('https://gemies.ai/@pepe/details', { warm: true });
check(title(list) === 'details pepe', 'and another, over it');
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1200);
check(title(texts()) === 'gemie mira', 'Back returns to the one under it');

// `href` writes the address with its `@`, never `%40`.
const href = texts().find((t) => t.startsWith('href')) ?? '';
check(
  href === 'href /@mira /agents/7 /plans/pro',
  `href writes the addresses as the routes name them ("${href}")`,
);

// A tap on "next" pushes the route the app names: its case's address is in the stack.
await open('gemies://@mira');
adb('shell', 'uiautomator', 'dump', '/sdcard/routes.xml');
const next = adb('shell', 'cat', '/sdcard/routes.xml').match(
  /text="next"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/,
);
if (next) {
  adb(
    'shell',
    'input',
    'tap',
    String((+next[1] + +next[3]) / 2),
    String((+next[2] + +next[4]) / 2),
  );
  await sleep(1200);
  check(title(texts()) === 'details mira', 'a push of a case at an address of its own shows it');
}
check(
  !adb('logcat', '-d', '-s', 'AndroidRuntime:E').includes('FATAL EXCEPTION'),
  'the app did not stop',
);
adb('shell', 'am', 'force-stop', 'so.bloom.routes');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
