#!/usr/bin/env node
// A NavigationStack's tab bar with `.tabBarStyle(.bare)`, on a real emulator: three glyphs and no labels, the tab in front on
// ChatGPT's plate (opaque `#1f1f1f`, 201 x 131 px at 420 dpi, 128 px above the window's foot, its glyph filled and in the foreground),
// the composer 30 px over it, a dot and a count on two tabs (17 px and 16 dp), a tap changes the page, and dragging a finger across
// the bar floats the tab's name over it. Every tab's glyph is filled while it is in front. Builds `tests/tab-bar-style`. The pixel
// figures are the ones measured on ChatGPT's captures (1080 x 2410, 420 dpi) and assume a 1080 x 2400 screen at 420 dpi in the dark scheme.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/tab-bar-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and a device.
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode } from '../../../scripts/visual-parity/png.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const dir = mkdtempSync(join(tmpdir(), 'tab-bar-'));
cpSync(join(here, '../tests/tab-bar-style'), dir, { recursive: true });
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
// The measurements are ChatGPT's dark ones.
adb('shell', 'cmd', 'uimode', 'night', 'yes');
adb('shell', 'am', 'force-stop', 'so.bloom.tabbar');
adb('logcat', '-c');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.tabbar/.MainActivity');
await sleep(3500);

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/tab-bar.xml');
  const xml = adb('shell', 'cat', '/sdcard/tab-bar.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (box)
      out.push({
        text: attr.text,
        desc: attr['content-desc'],
        selected: attr.selected === 'true',
        box: box.slice(1).map(Number),
      });
  }
  return out;
}
// A tab with a badge is named "<title>, New activity" (or "3 new").
const tab = (name) => nodes().find((n) => n.desc === name || n.desc?.startsWith(`${name}, `));
const centre = (n) => [(n.box[0] + n.box[2]) / 2, (n.box[1] + n.box[3]) / 2];
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

// A page of the stack with an underlay: red under the status bar and the camera's cutout too (the stack's screen leaves their room clear
// around the content, not around the underlay).
{
  const top = decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
  const at = (x, y) => [...top.data.slice((y * top.width + x) * 4, (y * top.width + x) * 4 + 3)];
  const red = ([r, g, b]) => r > 150 && g < 70 && b < 80;
  check(
    red(at(Math.round(top.width * 0.7), 20)) && red(at(Math.round(top.width * 0.5), 20)),
    "a stack page's underlay is drawn under the status bar and the camera's cutout",
  );
}
const screenshot = () =>
  decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
const pixelOf = (image, x, y) => [
  ...image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3),
];
const boxOf = (image, test, x0, x1, y0, y1) => {
  let box = [Infinity, -Infinity, Infinity, -Infinity];
  let count = 0;
  for (let y = y0; y < Math.min(y1, image.height); y++)
    for (let x = x0; x < Math.min(x1, image.width); x++)
      if (test(pixelOf(image, x, y))) {
        count++;
        box = [Math.min(box[0], x), Math.max(box[1], x), Math.min(box[2], y), Math.max(box[3], y)];
      }
  return { box, count, width: box[1] - box[0] + 1, height: box[3] - box[2] + 1 };
};
const near = (value, want, tolerance) => Math.abs(value - want) <= tolerance;
// The plate, the composer over it, the glyphs and the badges, in pixels (1 dp = 2.625 px) against ChatGPT's capture: its plate is 201 x 131
// at `#1f1f1f`, 127 or 128 above the foot, the pill 30 over it; its dot 17 across, 26 right of and above the glyph's centre.
{
  const shot = screenshot();
  const isPlate = ([r, g, b]) => near(r, 0x1f, 1) && near(g, 0x1f, 1) && near(b, 0x1f, 1);
  const plate = boxOf(shot, isPlate, 0, 420, 1900, shot.height - 40);
  console.log(
    `plate ${plate.width} x ${plate.height} px at x ${plate.box[0]}, y ${plate.box[2]}..${plate.box[3]}, ${shot.height - 1 - plate.box[3]} px above the foot`,
  );
  check(
    near(plate.width, 201, 3) && near(plate.height, 131, 3),
    'the plate behind the tab in front is 201 x 131 px, opaque #1f1f1f (ChatGPT)',
  );
  check(
    near(shot.height - 1 - plate.box[3], 127.5, 3),
    "the plate's foot is 128 px above the window's foot (ChatGPT's 127 to 128)",
  );
  // The pill's foot over a red page (the underlay): the last row at a column the rows' text never reaches that is not the page's red.
  const redPage = ([r, g, b]) => r > 150 && g < 80 && b < 90;
  let pillFoot = 0;
  for (let y = 1900; y < plate.box[2]; y++) if (!redPage(pixelOf(shot, 700, y))) pillFoot = y;
  console.log(`the composer's foot is ${plate.box[2] - pillFoot - 1} px over the plate`);
  check(
    near(plate.box[2] - pillFoot - 1, 30.5, 3),
    "the composer clears the plate by 30 px (ChatGPT's 30 to 31)",
  );
  // The glyph in front is filled and in the foreground, not the accent (#1dfc00): pale, with no strong green.
  const ink = ([r, g, b]) => r > 150 && g > 150 && b > 100;
  const front = boxOf(
    shot,
    ink,
    plate.box[0] + 20,
    plate.box[1] - 20,
    plate.box[2] + 10,
    plate.box[3] - 10,
  );
  console.log(`the glyph in front is ${front.width} x ${front.height} px (ChatGPT's 55 x 52)`);
  check(
    near(front.width, 55, 6) && near(front.height, 52, 6),
    "the glyph in front is as large as ChatGPT's (55 x 52 px)",
  );
  const middle = (plate.box[0] + plate.box[1]) / 2;
  const sample = pixelOf(shot, Math.round(middle), Math.round((plate.box[2] + plate.box[3]) / 2));
  const bright = boxOf(
    shot,
    ([r, g, b]) => r > 200 && b > 150,
    plate.box[0] + 20,
    plate.box[1] - 20,
    plate.box[2] + 10,
    plate.box[3] - 10,
  );
  check(
    bright.count > 400,
    `the glyph in front is the foreground's colour, not the accent (${bright.count} pale pixels; centre ${sample})`,
  );
  // The dot on the middle tab: 17 px across, its centre 26 px right of and above the glyph's centre.
  const glyph = boxOf(shot, ink, 480, 600, plate.box[2] + 20, plate.box[3] - 10);
  const accent = ([r, g, b]) => g > 200 && r < 80 && b < 60;
  const dot = boxOf(shot, accent, 480, 640, plate.box[2] - 20, plate.box[3]);
  console.log(`the dot is ${dot.width} x ${dot.height} px`);
  check(near(dot.width, 17, 2) && near(dot.height, 17, 2), "the dot is 17 px across (ChatGPT's)");
  const glyphCentre = [(glyph.box[0] + glyph.box[1]) / 2, (glyph.box[2] + glyph.box[3]) / 2];
  const dotCentre = [(dot.box[0] + dot.box[1]) / 2, (dot.box[2] + dot.box[3]) / 2];
  check(
    near(dotCentre[0] - glyphCentre[0], 26, 5) && near(glyphCentre[1] - dotCentre[1], 26, 5),
    `the dot sits at the glyph's top end (offset ${dotCentre[0] - glyphCentre[0]}, ${dotCentre[1] - glyphCentre[1]} against ChatGPT's 26, -26)`,
  );
  // The count on the last tab: a 16 dp pill with its number, announced by its tab.
  const pill = boxOf(
    shot,
    ([r, g, b]) => b > 180 && r < 60 && g > 80 && g < 140,
    780,
    960,
    plate.box[2] - 20,
    plate.box[3],
  );
  check(
    near(pill.width, 42, 4) && near(pill.height, 42, 4),
    `a count is a 16 dp pill (${pill.width} x ${pill.height} px)`,
  );
}
const all = nodes();
check(
  ['Alia', 'Gemies', 'Activity'].every((name) =>
    all.some((n) => n.desc === name || n.desc?.startsWith(`${name}, `)),
  ),
  'the bar has its three tabs',
);
check(
  !all.some((n) => ['Alia', 'Gemies', 'Activity'].includes(n.text)),
  'the bare bar draws no labels',
);
check(
  tab('Gemies')?.desc === 'Gemies, New activity',
  'a tab with a dot is announced as having new activity',
);
check(tab('Activity')?.desc === 'Activity, 3 new', 'a tab with a count is announced with it');
check(tab('Alia')?.selected === true, 'the first tab is the one in front');
const [gx, gy] = centre(tab('Gemies'));
adb('shell', 'input', 'tap', String(Math.round(gx)), String(Math.round(gy)));
await sleep(900);
check(
  Boolean(nodes().find((n) => n.text === 'Gemies page')) && tab('Gemies')?.selected === true,
  'a tap on a tab shows its page',
);

// Every tab's glyph is its filled form while it is in front: more ink than its outline had (the sparkle, the robot and the bell).
{
  const inkOf = (centre) => {
    const shot = screenshot();
    return boxOf(
      shot,
      ([r, g, b]) => r > 150 && g > 150 && b > 100,
      Math.round(centre - 60),
      Math.round(centre + 60),
      2150,
      2260,
    ).count;
  };
  const names = ['Alia', 'Gemies', 'Activity'];
  const centres = names.map((name) => centre(tab(name))[0]);
  const filled = [];
  const outline = [];
  for (const [i, name] of names.entries()) {
    const [x, y] = centre(tab(name));
    adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y)));
    await sleep(900);
    filled[i] = inkOf(centres[i]);
    // Any other tab is in front now: this one is its outline.
    const other = names[(i + 1) % names.length];
    const [ox, oy] = centre(tab(other));
    adb('shell', 'input', 'tap', String(Math.round(ox)), String(Math.round(oy)));
    await sleep(900);
    outline[i] = inkOf(centres[i]);
  }
  for (const [i, name] of names.entries())
    check(
      filled[i] > outline[i] * 1.1,
      `${name} draws its filled glyph in front (${filled[i]} px of ink against ${outline[i]} as an outline)`,
    );
  const [fx, fy] = centre(tab('Gemies'));
  adb('shell', 'input', 'tap', String(Math.round(fx)), String(Math.round(fy)));
  await sleep(900);
}

// A finger held down on the bar, across it: the tab's name floats over the bar (a dark chip with the name above the rail).
const bar = tab('Activity');
const [ax, ay] = centre(bar);
const drag = execFile(adbPath, [
  '-s',
  serial,
  'shell',
  'input',
  'swipe',
  String(Math.round(gx)),
  String(Math.round(gy)),
  String(Math.round(ax)),
  String(Math.round(ay)),
  '4000',
]);
await sleep(2500);
const shot = decode(
  execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
);
const dark = ([r, g, b]) => r + g + b < 200;
const pixel = (x, y) => [
  ...shot.data.slice((y * shot.width + x) * 4, (y * shot.width + x) * 4 + 3),
];
// The chip is centred over the tab the finger is on, above the bar's top.
let chip = false;
for (let x = Math.round(ax) - 40; x <= Math.round(ax) + 40; x += 8) {
  for (let y = bar.box[1] - 90; y < bar.box[1] - 10; y += 6) if (dark(pixel(x, y))) chip = true;
}
check(chip, 'dragging across the bar floats the name of the tab under the finger over it');
await new Promise((done) => drag.on('exit', done));
await sleep(800);
check(tab('Activity')?.selected === true, 'letting go chooses the tab under the finger');
check(
  !adb('logcat', '-d', '-s', 'AndroidRuntime:E').includes('FATAL EXCEPTION'),
  'the app did not stop',
);
adb('shell', 'cmd', 'uimode', 'night', 'no');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
