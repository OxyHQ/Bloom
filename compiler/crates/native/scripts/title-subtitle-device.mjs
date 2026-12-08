#!/usr/bin/env node
// A top toolbar's second line on a real emulator (`tests/title-subtitle`): a live status under the name in the capsule that the test changes
// ("Thinking…", "Typing…", none), a handle on a plain title, and a title that is one button with a line under its name. The name stays at the screen's
// centre through every change; the line is under it, smaller, and goes away with its text.
//
//   ANDROID_SERIAL=emulator-5608 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/title-subtitle-device.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'title-subtitle-'));
cpSync(join(here, '../tests/title-subtitle'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', 'so.bloom.titlesubtitle');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.titlesubtitle/.MainActivity');
await sleep(3000);

const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
const width = Number(adb('shell', 'wm', 'size').match(/(\d+)x(\d+)/)[1]);
const centre = width / 2;
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/title-subtitle.xml');
  const xml = adb('shell', 'cat', '/sdcard/title-subtitle.xml');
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
const mid = (n) => (n.box[0] + n.box[2]) / 2;
const high = (n) => n.box[3] - n.box[1];
const tapLabel = async (label) => {
  const n = nodes().find((x) => x.text === label);
  adb(
    'shell',
    'input',
    'tap',
    String(Math.round(mid(n))),
    String(Math.round((n.box[1] + n.box[3]) / 2)),
  );
  await sleep(700);
};
const shot = (name) => {
  if (!shots) return;
  const png = execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], {
    maxBuffer: 1 << 26,
  });
  writeFileSync(join(shots, `title-subtitle-${name}.png`), png);
};
const find = (all, text) => all.find((n) => n.text === text);

// 1. A live status.
let all = nodes();
let name = find(all, 'Pepe');
let line = find(all, 'Thinking…');
check(Boolean(name) && Boolean(line), 'the name and its status line are drawn');
check(
  line.box[1] >= name.box[3] - 2,
  `the line is under the name (name ${name.box}, line ${line.box})`,
);
check(
  high(line) < high(name),
  `the line is smaller than the name (${high(line)} < ${high(name)} px)`,
);
check(
  Math.abs(mid(name) - centre) <= 1,
  `the name is at the centre with a line (${mid(name)} of ${centre})`,
);
check(Math.abs(mid(line) - centre) <= 1, `the line is centred under it (${mid(line)})`);
shot('thinking');
await tapLabel('status');
all = nodes();
line = find(all, 'Typing…');
name = find(all, 'Pepe');
check(Boolean(line), 'a changed status replaces the text');
check(!find(all, 'Thinking…'), 'the old text is gone');
check(Math.abs(mid(name) - centre) <= 1, `the name stays at the centre (${mid(name)})`);
shot('typing');
await tapLabel('status');
all = nodes();
check(!find(all, 'Typing…') && !find(all, 'Thinking…'), 'no status removes the line');
name = find(all, 'Pepe');
check(Math.abs(mid(name) - centre) <= 1, `the name is at the centre with no line (${mid(name)})`);
shot('none');
await tapLabel('status');
check(Boolean(find(nodes(), 'Thinking…')), 'the status comes back');
await tapLabel('next');

// 2. A handle on a plain title.
all = nodes();
name = find(all, 'Pepe');
line = find(all, '@pepe');
check(Boolean(name) && Boolean(line), 'a handle is drawn under a plain title');
check(
  Math.abs(mid(name) - centre) <= 1 && Math.abs(mid(line) - centre) <= 1,
  `both are at the centre (${mid(name)}, ${mid(line)})`,
);
shot('handle');
await tapLabel('next');

// 3. A title that is one button, with a line under its name.
all = nodes();
const title = find(all, 'Open Pepe');
check(Boolean(title), 'the title is one node named by its label');
check(Math.abs(mid(title) - centre) <= 1, `the button is at the centre (${mid(title)})`);
shot('button');
await tapLabel('Open Pepe');
check(find(nodes(), 'Note: title'), 'a tap on the title runs its action');
console.log(`\nscreen ${width} px wide at ${density * 160} dpi, centre ${centre}`);
adb('shell', 'am', 'force-stop', 'so.bloom.titlesubtitle');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
