#!/usr/bin/env node
// A centred top-toolbar title is at the centre of the toolbar, whatever its sides hold (`tests/title-center`): no controls, a lone back, a back and
// one button, a menu and a capsule of two icons (a normal ChatGPT chat), a name too long for the room (the capsule narrows and ends in an ellipsis,
// it does not move), an inline title with no visual, and a start-aligned title (which must still follow the leading control).
// The measure lives here and nowhere in the toolbar: the toolbar only distributes (weights), and this reads the accessibility tree.
//
//   ANDROID_SERIAL=emulator-5608 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/title-center-device.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'title-center-'));
cpSync(join(here, '../tests/title-center'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', 'so.bloom.titlecenter');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.titlecenter/.MainActivity');
await sleep(3000);

const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
const width = Number(adb('shell', 'wm', 'size').match(/(\d+)x(\d+)/)[1]);
const centre = width / 2;
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/title-center.xml');
  const xml = adb('shell', 'cat', '/sdcard/title-center.xml');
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
const px = (n) => `${n.box[0]}-${n.box[2]} (centre ${mid(n)})`;
const table = [];

async function measure(name, { title, sides, centred }) {
  const all = nodes();
  const label = all.find((n) => n.text === title);
  const visual = all.find((n) => n.text === 'visual');
  check(Boolean(label), `${name}: the title is drawn`);
  if (!label) return;
  const off = mid(label) - centre;
  table.push({ name, text: px(label), visual: visual ? px(visual) : '-', off });
  if (centred) {
    check(
      Math.abs(off) <= 1,
      `${name}: the title's text is at the centre of the screen (${px(label)}, ${off} px off ${centre})`,
    );
    if (visual) {
      check(
        Math.abs(mid(visual) - centre) <= 1,
        `${name}: the visual is at the centre of the screen (${px(visual)})`,
      );
    }
  }
  for (const side of sides) {
    const control = all.find((n) => n.text === side.label);
    check(Boolean(control), `${name}: the ${side.label} control is drawn`);
    if (!control) continue;
    if (side.at === 'start') {
      check(
        control.box[2] <= label.box[0],
        `${name}: ${side.label} (${px(control)}) is clear of the title (${px(label)})`,
      );
      check(control.box[0] >= 0, `${name}: ${side.label} starts inside the screen`);
    } else {
      check(
        control.box[0] >= label.box[2],
        `${name}: ${side.label} (${px(control)}) is clear of the title (${px(label)})`,
      );
      check(control.box[2] <= width, `${name}: ${side.label} ends inside the screen`);
    }
  }
  if (shots) {
    const png = execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], {
      maxBuffer: 1 << 26,
    });
    writeFileSync(join(shots, `title-center-${name.replace(/\W+/g, '-')}.png`), png);
  }
}
const next = async () => {
  const n = nodes().find((x) => x.text === 'next');
  adb(
    'shell',
    'input',
    'tap',
    String(Math.round(mid(n))),
    String(Math.round((n.box[1] + n.box[3]) / 2)),
  );
  await sleep(700);
};

const cases = [
  ['no controls', { title: 'Pepe', sides: [], centred: true }],
  ['back alone', { title: 'Pepe', sides: [{ label: 'back', at: 'start' }], centred: true }],
  [
    'back and one button',
    {
      title: 'Pepe',
      sides: [
        { label: 'back', at: 'start' },
        { label: 'more', at: 'end' },
      ],
      centred: true,
    },
  ],
  [
    'menu and a capsule of two',
    {
      title: 'Pepe',
      sides: [
        { label: 'menu', at: 'start' },
        { label: 'call', at: 'end' },
        { label: 'more', at: 'end' },
      ],
      centred: true,
    },
  ],
  [
    'a name too long',
    {
      title: 'Product and design with an extraordinarily long name that cannot fit',
      sides: [
        { label: 'menu', at: 'start' },
        { label: 'call', at: 'end' },
        { label: 'more', at: 'end' },
      ],
      centred: true,
    },
  ],
  [
    'inline, no visual',
    {
      title: 'Pepe',
      sides: [
        { label: 'menu', at: 'start' },
        { label: 'more', at: 'end' },
      ],
      centred: true,
    },
  ],
  [
    'start aligned',
    {
      title: 'Pepe',
      sides: [
        { label: 'menu', at: 'start' },
        { label: 'more', at: 'end' },
      ],
      centred: false,
    },
  ],
];
for (const [name, spec] of cases) {
  await measure(name, spec);
  await next();
}
console.log(`\nscreen ${width} px wide at ${density * 160} dpi, centre ${centre}`);
console.table(table);
adb('shell', 'am', 'force-stop', 'so.bloom.titlecenter');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
