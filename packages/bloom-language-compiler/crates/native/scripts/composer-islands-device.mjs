#!/usr/bin/env node
// The composer's two groupings on a real emulator, measured against each other: the pill (`layout: "pill"`, everything in one capsule) and the chat's islands
// (`layout: "chat"`, the field in its capsule and the action a circle of its own) are the same composer taken apart. Their boxes are as high (52 dp), their
// leading controls are the same size at the same distance from the edge, and the action of the islands is a circle as high as the capsule. Builds `tests/composer-islands`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/composer-islands-device.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'composer-islands-'));
cpSync(join(here, '../tests/composer-islands'), dir, { recursive: true });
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
adb('shell', 'am', 'force-stop', 'so.bloom.composerislands');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.composerislands/.MainActivity');
await sleep(3500);

const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
const dp = (px) => px / density;
const out = {};
adb('shell', 'uiautomator', 'dump', '/sdcard/composer-islands.xml');
for (const m of adb('shell', 'cat', '/sdcard/composer-islands.xml').matchAll(/<node ([^>]*)>/g)) {
  const attr = Object.fromEntries(
    [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
  );
  const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
  const name = attr['content-desc'] || attr.text;
  if (box && name) out[name] = box.slice(1).map(Number);
}
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const height = (b) => b[3] - b[1];
const width = (b) => b[2] - b[0];
const pill = out['pill-box'],
  chat = out['chat-box'],
  addP = out['Add pill'],
  addC = out['Add chat'],
  micP = out['Dictate pill'],
  micC = out['Dictate chat'];
check(
  Boolean(pill && chat && addP && addC && micP && micC),
  'both composers and their controls are on screen',
);
check(
  Math.abs(height(pill) - height(chat)) <= 1,
  `the pill and the islands are as high (${dp(height(pill)).toFixed(1)} and ${dp(height(chat)).toFixed(1)} dp)`,
);
check(
  Math.abs(dp(height(pill)) - 52) <= 0.6 && Math.abs(dp(height(chat)) - 52) <= 0.6,
  'both are 52 dp high',
);
check(
  Math.abs(width(addP) - width(addC)) <= 1 && Math.abs(dp(width(addP)) - 36) <= 0.6,
  `the leading control is 36 dp in both (${dp(width(addP)).toFixed(1)} and ${dp(width(addC)).toFixed(1)})`,
);
const insetP = dp(addP[1] - pill[1]),
  insetC = dp(addC[1] - chat[1]);
check(
  Math.abs(insetP - 8) <= 0.6 && Math.abs(insetC - 8) <= 0.6,
  `it sits 8 dp from the top edge in both (${insetP.toFixed(1)} and ${insetC.toFixed(1)})`,
);
const startP = dp(addP[0] - pill[0]),
  startC = dp(addC[0] - chat[0]);
check(
  Math.abs(startP - 8) <= 0.6 && Math.abs(startC - 8) <= 0.6,
  `and 8 dp from the start edge (${startP.toFixed(1)} and ${startC.toFixed(1)})`,
);
check(
  Math.abs(height(micC) - height(chat)) <= 1 && Math.abs(width(micC) - height(chat)) <= 1,
  `the islands' action is a circle as high as the capsule (${dp(width(micC)).toFixed(1)} x ${dp(height(micC)).toFixed(1)} dp)`,
);
check(
  Math.abs(width(micP) - width(addP)) <= 1,
  `the pill's own mic is the pill's control size (${dp(width(micP)).toFixed(1)} dp)`,
);
check(chat[2] - micC[2] <= 1, "the action circle ends at the composer's end edge");
// The action in each of its states is a circle of 52 dp, read in the glass's own pixels over the red page: the voice button of an empty draft, send with
// text and stop while it streams (the glass kept the radius of its size's rung, 44, so at 52 it was a rounded square). The box is 52 dp across and no row
// of its left edge is more than 2 px off the circle's.
const shot = decode(
  execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
);
const px = (x, y) => {
  const k = (y * shot.width + x) * 4;
  return [shot.data[k], shot.data[k + 1], shot.data[k + 2]];
};
const page = px(4, 400);
const differs = ([r, g, b]) =>
  Math.abs(r - page[0]) + Math.abs(g - page[1]) + Math.abs(b - page[2]) > 45;
for (const [state, name] of [
  ['voice', 'Dictate voice'],
  ['send', 'Send message'],
  ['stop', 'Stop generating'],
]) {
  const node = out[name];
  if (!node) {
    check(false, `the ${state} action is on screen`);
    continue;
  }
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let y = node[1] - 3; y < node[3] + 3; y++)
    for (let x = node[0] - 3; x < node[2] + 3; x++)
      if (differs(px(x, y))) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const want = 52 * density;
  check(
    Math.abs(w - want) <= 2 && Math.abs(h - want) <= 2,
    `${state}: the action's glass is ${dp(w).toFixed(1)} x ${dp(h).toFixed(1)} dp (52 wanted)`,
  );
  const r = Math.min(w, h) / 2;
  const cx = x0 + w / 2;
  const cy = y0 + h / 2;
  let worst = 0;
  for (let y = Math.ceil(y0 + r * 0.25); y <= Math.floor(y1 - r * 0.25); y++) {
    let left = -1;
    for (let x = x0 - 2; x <= x1; x++)
      if (differs(px(x, y))) {
        left = x;
        break;
      }
    // (The glass may be a pixel taller than wide: an ellipse of the two half axes.)
    const edge = cx - (w / 2) * Math.sqrt(Math.max(0, 1 - ((y + 0.5 - cy) / (h / 2)) ** 2));
    worst = Math.max(worst, Math.abs(left - edge));
  }
  check(
    worst <= 2,
    `${state}: the action is a circle (no row of its edge is more than ${worst.toFixed(1)} px off, 2 allowed; a rounded square is 13)`,
  );
}
adb('shell', 'am', 'force-stop', 'so.bloom.composerislands');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
