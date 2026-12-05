#!/usr/bin/env node
// Navigation by panel on a real emulator (`tests/panel-navigation`): two panels side by side, each a `NavigationStack` with a history of its own. A tap in a panel moves
// that panel alone, the system's Back goes to the active panel, Forward and go(-2) act on the panel they are pressed in, and a link opens a third panel.
//
//   ANDROID_SERIAL=emulator-5640 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/panel-navigation-device.mjs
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
const PACKAGE = 'so.bloom.panels';

const dir = mkdtempSync(
  join(
    process.env.CLAUDE_JOB_DIR ? join(process.env.CLAUDE_JOB_DIR, 'tmp') : tmpdir(),
    'panel-navigation-',
  ),
);
cpSync(join(here, '../tests/panel-navigation'), dir, { recursive: true });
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
await sleep(3500);

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/panel-navigation.xml');
  const xml = adb('shell', 'cat', '/sdcard/panel-navigation.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (box)
      out.push({ text: attr.text, desc: attr['content-desc'], box: box.slice(1).map(Number) });
  }
  return out;
}
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const shot = (name) => {
  if (!shots) return;
  writeFileSync(
    join(shots, `panel-navigation-${name}.png`),
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }),
  );
};
const centre = (n) => [
  Math.round((n.box[0] + n.box[2]) / 2),
  Math.round((n.box[1] + n.box[3]) / 2),
];
/** The nodes that say `text`, from the left: one per panel that shows it. */
const byX = (text) =>
  nodes()
    .filter((n) => n.text === text || n.desc === text)
    .sort((a, b) => a.box[0] - b.box[0]);
/** Taps the `panel`th (from the left) node that says `text`. */
const tap = async (text, panel = 0) => {
  const n = byX(text)[panel];
  if (!n) throw new Error(`no ${text} in panel ${panel}`);
  adb('shell', 'input', 'tap', ...centre(n).map(String));
  await sleep(900);
};
const pages = () => {
  // The page's own line (labelled `page`), not the title the toolbar draws again.
  const all = nodes().filter(
    (n) => n.desc === 'page' && /^(home|chat \w+|page \d+)$/.test(n.text ?? ''),
  );
  return all.sort((a, b) => a.box[0] - b.box[0]).map((n) => n.text);
};
const status = () =>
  nodes().find((n) => n.text?.startsWith('active ') || n.desc === 'status')?.text;
const back = async () => {
  adb('shell', 'input', 'keyevent', '4');
  await sleep(900);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

check(same(pages(), ['home', 'home']), `two panels draw their own home (${pages()})`);
check(status() === 'active left of 2', `the left panel is active (${status()})`);
await tap('Open chat', 0);
check(
  same(pages(), ['chat next', 'home']),
  `a link in the left panel moves the left alone (${pages()})`,
);
await tap('Push page', 1);
check(
  same(pages(), ['chat next', 'page 3']),
  `a push in the right panel leaves the left one (${pages()})`,
);
shot('two');
// The system's Back goes to the active (left) panel.
await back();
check(
  same(pages(), ['home', 'page 3']),
  `the system's Back goes back in the active panel alone (${pages()})`,
);
// Forward in the left panel brings back what Back left.
await tap('Forward', 0);
check(same(pages(), ['chat next', 'page 3']), `Forward brings the screen Back left (${pages()})`);
await tap('Back', 0);
check(same(pages(), ['home', 'page 3']), `a Back button goes back in its panel (${pages()})`);
// The right panel becomes the active one: the system's Back is its.
await tap('activate-right', 0);
check(status() === 'active right of 2', `the right panel is the active one (${status()})`);
await back();
check(
  same(pages(), ['home', 'home']),
  `the system's Back now goes back in the right panel (${pages()})`,
);
// go(-2) in the left panel.
await tap('Push page', 0);
await tap('Open chat', 0);
check(same(pages(), ['chat next', 'home']), `the left panel went two screens on (${pages()})`);
await tap('Back 2', 0);
check(same(pages(), ['home', 'home']), `go(-2) takes the left panel to its start (${pages()})`);
// A link that opens beside: a third panel starting from that path.
await tap('Open beside', 0);
check(status() === 'active right of 3', `a third panel is opened (${status()})`);
check(
  same(pages(), ['home', 'home', 'chat beside']),
  `it starts from the path of the link (${pages()})`,
);
shot('three');
adb('shell', 'am', 'force-stop', PACKAGE);
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
