#!/usr/bin/env node
// `TopToolbar.titleAction` on a real emulator: the title (a visual and its text) is one button: named, a button to the accessibility tree, at least 44 dp each
// way; a tap on it runs the action, and a tap on the trailing button of the same toolbar does not. Builds `tests/title-action`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/title-action-device.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'title-action-'));
cpSync(join(here, '../tests/title-action'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', 'so.bloom.titleaction');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.titleaction/.MainActivity');
await sleep(3000);

const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/title-action.xml');
  const xml = adb('shell', 'cat', '/sdcard/title-action.xml');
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
        cls: attr.class,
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
const note = () => nodes().find((n) => n.text.startsWith('Note:'))?.text ?? '';
const tapOn = (n) =>
  adb(
    'shell',
    'input',
    'tap',
    String(Math.round((n.box[0] + n.box[2]) / 2)),
    String(Math.round((n.box[1] + n.box[3]) / 2)),
  );

const title = nodes().find((n) => n.text === 'Open Pepe');
check(Boolean(title), 'the title is a node named by its label');
check(
  Boolean(title?.clickable) && /Button/.test(title?.cls ?? ''),
  `it is a button to the accessibility tree (${title?.cls}, clickable ${title?.clickable})`,
);
const [w, h] = [(title.box[2] - title.box[0]) / density, (title.box[3] - title.box[1]) / density];
check(w >= 44 && h >= 44, `it is at least 44 dp each way (${w.toFixed(0)} x ${h.toFixed(0)} dp)`);
check(note() === 'Note: idle', `nothing ran yet (${note()})`);
tapOn(title);
await sleep(600);
check(note() === 'Note: title', `a tap on the title runs its action (${note()})`);
const more = nodes().find((n) => n.text === 'More');
tapOn(more);
await sleep(600);
check(
  note() === 'Note: more',
  `a tap on the trailing button runs the button's own, not the title's (${note()})`,
);
check(more.box[0] >= title.box[2], 'the trailing button is outside the title button');
adb('shell', 'am', 'force-stop', 'so.bloom.titleaction');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
