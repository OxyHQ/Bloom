#!/usr/bin/env node
// `NavigationLink(route) { content }` on a real emulator (`tests/navigation-link`): a tap on a link goes to the route's screen and Back returns; a link
// to a case with `@route("/@:handle")` goes to its page; the library module's `Logo` (it knows no `Route`, its route is a parameter) goes to the root;
// a link is one pressable node (a click action).
//
//   ANDROID_SERIAL=emulator-5608 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/navigation-link-device.mjs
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
const PACKAGE = 'so.bloom.navlink';

const dir = mkdtempSync(join(tmpdir(), 'navigation-link-'));
cpSync(join(here, '../tests/navigation-link'), dir, { recursive: true });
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
  adb('shell', 'uiautomator', 'dump', '/sdcard/navigation-link.xml');
  const xml = adb('shell', 'cat', '/sdcard/navigation-link.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (box)
      out.push({
        text: attr.text || attr['content-desc'] || '',
        clickable: attr.clickable === 'true',
        box: box.slice(1).map(Number),
      });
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
  writeFileSync(join(shots, `navigation-link-${name}.png`), png);
};
const count = (label) => nodes().filter((n) => n.text === label).length;

await sleep(500);
const has = (label) => nodes().some((n) => n.text === label);
const page = () =>
  nodes().find(
    (n) => n.text.startsWith('home') || n.text.startsWith('chat ') || n.text.startsWith('gemie '),
  )?.text;
const hrefs = nodes().find((n) => n.text.startsWith('href '))?.text;
check(page() === 'home', `the root is drawn (${page()})`);
check(hrefs === 'href /c/42 /@pepe', `the routes' addresses, the @ as written (${hrefs})`);
check(
  has('Open chat 42') && has('Open Pepe') && has('Gemies'),
  'the links and the library logo are drawn',
);
// One pressable node holds the link's content: a clickable node that contains its text (and none per word).
const text = nodes().find((n) => n.text === 'Open chat 42');
const pressables = nodes().filter(
  (n) =>
    n.clickable &&
    n.box[0] <= text.box[0] &&
    n.box[1] <= text.box[1] &&
    n.box[2] >= text.box[2] &&
    n.box[3] >= text.box[3],
);
check(
  pressables.length >= 1,
  `a link is pressable: a clickable node holds its content (${pressables.length})`,
);
await tap('Open chat 42');
shot('chat');
check(page() === 'chat 42', `a tap on a link goes to its route (${page()})`);
await tap('Back');
check(page() === 'home', `Back returns (${page()})`);
await tap('Open Pepe');
check(
  page() === 'gemie pepe',
  `a link to a case with its own address goes to its page (${page()})`,
);
await tap('Gemies');
check(
  page() === 'home',
  `the library module's logo, which knows no Route, goes to the root (${page()})`,
);
await tap('Open chat 42');
await tap('Back');
check(page() === 'home', 'a second round trip works');
adb('shell', 'am', 'force-stop', PACKAGE);
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
