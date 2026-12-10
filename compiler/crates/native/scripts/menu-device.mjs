#!/usr/bin/env node
// A menu and a select open where their control is, on a real emulator: a glass panel under the control (no handle, no
// bottom sheet), Back closes it, a row chooses and closes it. Builds `tests/menu-device`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/menu-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and a device.
import { execFileSync, spawnSync } from 'node:child_process';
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

const dirs = [];
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};
/** Builds `tests/<name>` and installs it; the app starts from its launcher. */
function install(name) {
  const dir = mkdtempSync(join(tmpdir(), `${name}-`));
  dirs.push(dir);
  cpSync(join(here, '../tests', name), dir, { recursive: true });
  run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
  run(
    process.env.GRADLE ?? 'gradle',
    ['--offline', ':app:assembleDebug', '--console=plain', '-q'],
    join(dir, '.bloom/native/android'),
  );
  adb(
    'install',
    '-r',
    join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'),
  );
}
function start(appId) {
  adb('shell', 'am', 'force-stop', appId);
  adb('logcat', '-c');
  adb('shell', 'am', 'start', '-W', '-n', `${appId}/.MainActivity`);
}
const dir = null;
install('menu-device');
install('menu-composer');
start('so.bloom.menus');
await sleep(3500);

/** The screen's nodes: text and bounds. */
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/menu-device.xml');
  const xml = adb('shell', 'cat', '/sdcard/menu-device.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const text = attr.text || attr['content-desc'];
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (text && box)
      out.push({
        text,
        checked: attr.checked === 'true',
        x: (+box[1] + +box[3]) / 2,
        y: (+box[2] + +box[4]) / 2,
      });
  }
  return out;
}
const find = (text) => nodes().find((n) => n.text === text || n.text.startsWith(text));
const tap = (n) => adb('shell', 'input', 'tap', String(Math.round(n.x)), String(Math.round(n.y)));
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

// The menu.
const trigger = find('Open menu');
tap(trigger);
await sleep(1200);
const poll = find('Poll');
check(Boolean(poll), 'the menu opens its rows');
check(
  Boolean(poll) && Boolean(trigger) && poll.y > trigger.y && poll.y - trigger.y < 600,
  'the rows are beside the control, not at the foot of a sheet',
);
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1200);
check(!find('Poll'), 'Back closes the menu and the app stays');
tap(find('Open menu'));
await sleep(1200);
tap(find('Contact'));
await sleep(1200);
check(Boolean(find('Picked: Contact')) && !find('Poll'), 'a row chooses and closes the menu');

// A submenu: its row opens its own rows in place of the menu's, Back returns to the menu, a row chooses and closes everything.
tap(find('Open menu'));
await sleep(1200);
tap(find('Share'));
await sleep(1200);
check(Boolean(find('Email')) && Boolean(find('Link')), 'a submenu row opens its own rows');
check(!find('Poll'), 'the submenu is in place of the menu');
tap(find('Email'));
await sleep(1200);
check(
  Boolean(find('Picked: Email')) && !find('Email') && !find('Share'),
  'a submenu row chooses and closes the whole menu',
);

// `.menuStyle(.sheet)`: the bottom sheet, by name.
tap(find('Open sheet'));
await sleep(1500);
const row = find('Sheet row');
check(
  Boolean(row) && row.y > 1500,
  '`.menuStyle(.sheet)` opens the bottom sheet (its row is at the foot of the window)',
);
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1500);
check(!find('Sheet row'), 'Back closes the sheet');

// The select.
tap(find('Language'));
await sleep(1200);
check(
  Boolean(find('English')) && Boolean(find('Français')),
  'the select opens its choices under the control',
);
check(
  find('Español')?.checked === true && find('English')?.checked === false,
  'the current choice is the one checked',
);
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1200);
check(!find('English'), 'Back closes the select');
tap(find('Language'));
await sleep(1200);
tap(find('English'));
await sleep(1200);
check(
  Boolean(find('Language is en')) && !find('Français'),
  'a choice is made and the select closes',
);

// A menu in the places that host its trigger in a view of its own (Bloom's `Menu` is anchored by a view the engine draws
// to): the composer's `leading` slot in a bottom toolbar that floats over the content (and follows the
// keyboard), a top toolbar's end, a row of the screen. Opening such a screen used to stop with "layouts are not part of
// the same hierarchy" (the trigger's glass sampled the screen from another composition).
start('so.bloom.menucomposer');
await sleep(3500);
const crashed = () => adb('logcat', '-d', '-s', 'AndroidRuntime:E').includes('FATAL EXCEPTION');
check(
  !crashed() && Boolean(find('Picked: Nothing')),
  'a screen with menus in its toolbars and its composer opens',
);
const near = (item, trigger) =>
  Boolean(item) && Boolean(trigger) && Math.abs(item.y - trigger.y) < 700;
for (const [control, row, label] of [
  ['Add', 'Files', "the composer's leading menu"],
  ['More Head', 'Head one', "the top toolbar's menu"],
  ['More Row', 'Row two', 'a menu in a row'],
]) {
  const opener = find(control);
  check(Boolean(opener), `${label} has its control`);
  if (!opener) continue;
  tap(opener);
  await sleep(1400);
  const item = find(row);
  check(near(item, opener) && !crashed(), `${label} opens beside its control`);
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  await sleep(1000);
  check(!find(row), `Back closes ${label}`);
}
// A submenu in that menu, which opens above its control (the panel is held inside the window): its header goes to the top of the
// submenu panel with the rows under it, Back returns to the first level and then closes, and a row of the second level runs.
tap(find('Add'));
await sleep(1300);
tap(find('Share'));
await sleep(1800);
const header = find('Share');
const contact = find('Contact');
check(
  Boolean(header) && Boolean(contact) && header.y < contact.y && !find('Files'),
  "a submenu opens its rows with its header above them, in place of the menu's",
);
const shot = decode(
  execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
);
const inkIn = (x0, y0, x1, y1) => {
  let n = 0;
  for (let y = Math.round(y0); y < Math.round(y1); y++) {
    for (let x = Math.round(x0); x < Math.round(x1); x++) {
      const at = (y * shot.width + x) * 4;
      if (shot.data[at] + shot.data[at + 1] + shot.data[at + 2] < 250) n++;
    }
  }
  return n;
};
check(
  header && inkIn(110, header.y - 30, 330, header.y + 30) > 150,
  'the header is drawn where the panel has it',
);
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1500);
check(
  Boolean(find('Files')) && !find('Contact'),
  'Back from the second level returns to the first',
);
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await sleep(1200);
check(!find('Files'), 'Back from the first level closes the menu');
tap(find('Add'));
await sleep(1300);
tap(find('Share'));
await sleep(1800);
tap(find('Contact'));
await sleep(1300);
check(
  Boolean(find('Picked: Contact')) && !find('Share'),
  'a row of the second level runs and closes the menu',
);
tap(find('Add'));
await sleep(1300);
tap(find('Files'));
await sleep(1200);
check(Boolean(find('Picked: Files')), "a row of the composer's menu is chosen");
// With the keyboard up (the composer's field focused, the bar following it) the menu still opens at its control.
tap(find('Message'));
await sleep(1500);
// A bar that follows the keyboard keeps a gap from it (8 dp by default): the pill's own padding (4 dp) and the gap lie between the
// add button and the keyboard's top, which the window manager's input method inset says.
{
  // The keyboard's top is the input method's inset source in the window dump.
  const keyboardTop = Number(
    adb('shell', 'dumpsys', 'window').match(/type=ime frame=\[\d+,(\d+)\]/)?.[1] ?? NaN,
  );
  const add = find('Add');
  const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
  const room = keyboardTop - (add.y + 47.5);
  check(
    Number.isFinite(keyboardTop) && room >= 11.5 * density,
    `the composer keeps a gap from the keyboard it follows (${Math.round(room / density)} dp from the add button to the keyboard)`,
  );
}
tap(find('Add'));
await sleep(1500);
check(Boolean(find('Files')) && !crashed(), "the composer's menu opens with the keyboard up");
for (const d of dirs) rmSync(d, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
