#!/usr/bin/env node
// A conversation's identity as a chat's top toolbar and a drawer row draw it, on a real emulator (`tests/avatars-header`):
//   - the 80 dp group in `TopToolbar(...).titleVisual(...)` (stacked, in its capsule) is drawn whole: its lowest face reaches the foot of
//     the 80 dp box instead of being cut where the toolbar's 44 dp row ends;
//   - an 80 dp group in a 48 dp frame is drawn whole too, hanging below the frame (the layer its gap is cut in used to cut it to the
//     frame: only the top half showed);
//   - the group of three at 36, 32 and 24 dp (a drawer row's) has Bloom's geometry, and at 36 dp (Codex's row) the faces are where Codex
//     measured them on `gemies-sidebar-movil.png`: the bottom two 14 dp apart, 14 dp under the top one, each face 16 dp across.
// The colours of the three gemies (Pepe violet, Mira pink, Luna cyan) are found in a capture and their boxes measured.
//
//   ANDROID_SERIAL=emulator-5596 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/avatars-header-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and an emulator (never a phone in use). The animations are turned off
// (uiautomator waits for a screen that is not drawing).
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
const PACKAGE = 'so.bloom.avatarsheader';

const dir = mkdtempSync(join(tmpdir(), 'avatars-header-'));
cpSync(join(here, '../tests/avatars-header'), dir, { recursive: true });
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
const saved = adb('shell', 'settings', 'get', 'global', 'animator_duration_scale').trim();
try {
  adb('shell', 'settings', 'put', 'global', 'animator_duration_scale', '0');
  adb('shell', 'am', 'force-stop', PACKAGE);
  adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`);
  await sleep(4000);
  const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
  const read = () => {
    adb('shell', 'uiautomator', 'dump', '/sdcard/avatars-header.xml');
    const xml = adb('shell', 'cat', '/sdcard/avatars-header.xml');
    const found = new Map();
    for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
      const attr = Object.fromEntries(
        [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
      );
      const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
      if (box) found.set(attr['content-desc'] || attr.text, box.slice(1).map(Number));
    }
    return found;
  };
  const shoot = () =>
    decode(
      execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
    );
  // The home page: a drawer row's groups and the 48 dp frame; then the chat, pushed over it with the app's own chain.
  let nodes = read();
  let img = shoot();
  const colours = { top: [0xa2, 0x5b, 0xff], left: [0xfa, 0x70, 0xab], right: [0x00, 0xb1, 0xff] };
  const near = (k, c) =>
    Math.abs(img.data[k] - c[0]) +
      Math.abs(img.data[k + 1] - c[1]) +
      Math.abs(img.data[k + 2] - c[2]) <
    40;
  /** Each face's box (dp from the group's top-left) from where its colour is, in a window of `rows` dp under the group's top. */
  const faces = (name, rows) => {
    const [x0, y0, x1] = nodes.get(name);
    const out = {};
    for (const [face, colour] of Object.entries(colours)) {
      let a = 1e9;
      let b = 1e9;
      let c = -1;
      let d = -1;
      for (let y = y0; y < Math.min(img.height, y0 + rows * density); y++)
        for (let x = x0 - 10; x < x1 + 10; x++)
          if (near((y * img.width + x) * 4, colour)) {
            a = Math.min(a, x);
            b = Math.min(b, y);
            c = Math.max(c, x);
            d = Math.max(d, y);
          }
      out[face] = {
        w: (c - a + 1) / density,
        h: (d - b + 1) / density,
        cx: ((a + c) / 2 - x0) / density,
        cy: ((b + d) / 2 - y0) / density,
        bottom: (d + 1 - y0) / density,
      };
    }
    return out;
  };

  // ---- a drawer row's group, against Bloom's geometry (computeConversationLayout, ring 1.5 under 40 dp)
  const round = (v) => Math.floor(v + 0.5);
  for (const [name, size] of [
    ['drawer-36', 36],
    ['drawer-32', 32],
    ['drawer-24', 24],
  ]) {
    const ring = 1.5;
    const d = round(size * 0.55) + ring * 2;
    const free = size - d;
    const f = faces(name, size + 8);
    // A face's box centre is not its bubble's centre (a heart and a diamond are not symmetric): +-1.5 dp.
    const apart = f.right.cx - f.left.cx;
    const under = f.left.cy - f.top.cy;
    check(
      Math.abs(apart - free) <= 1.5,
      `${name}: the bottom faces are ${apart.toFixed(1)} dp apart (Bloom's layout: ${free})`,
    );
    const inner = d - ring * 2;
    check(
      Math.abs(f.left.w - inner * 0.79) <= 1.2,
      `${name}: a face is ${f.left.w.toFixed(1)} dp across (${(inner * 0.79).toFixed(1)} expected of the ${inner} dp it is drawn in)`,
    );
    if (size === 36) {
      // Codex's row (`gemies-sidebar-movil.png`, 6x crops): the bottom faces' centres 14.0 dp apart, a face 16.2 across; the top face's
      // box centre is 14.1 over theirs. Anti-aliased edges of a capture add a half dp, hence the margins.
      check(
        Math.abs(apart - 14) <= 1.2,
        `drawer-36: ${apart.toFixed(1)} dp between the bottom faces against Codex's 14.0`,
      );
      check(
        Math.abs(f.left.w - 16.2) <= 1.0,
        `drawer-36: ${f.left.w.toFixed(1)} dp across against Codex's 16.2`,
      );
      console.log(
        `info drawer-36: the bottom faces ${under.toFixed(1)} dp under the top face's colour box (Codex: 14.1 to a box with its beret)`,
      );
    }
  }
  // ---- an 80 dp group in a 48 dp frame: whole, hanging below it
  const trap = faces('trap-group', 100);
  check(
    trap.right.bottom >= 70 && trap.right.h >= 31,
    `an 80 dp group in a 48 dp frame hangs below it, whole (cyan face ${trap.right.h.toFixed(1)} dp tall, to ${trap.right.bottom.toFixed(1)} dp)`,
  );

  // ---- the chat: a screen pushed in the reveal drawer's stack, a list under an overlay toolbar (.scrollEdge(.soft)), an overlay composer,
  // the title one button (.titleAction), the visual given in a closure
  const open = nodes.get('open-chat');
  adb(
    'shell',
    'input',
    'tap',
    String(Math.round((open[0] + open[2]) / 2)),
    String(Math.round((open[1] + open[3]) / 2)),
  );
  await sleep(2500);
  nodes = read();
  img = shoot();
  // `.titleAction` makes the whole title one node named by its label, so the group's own node is not in the tree: the title's box starts at the group's top.
  const header = faces('Open the group', 100);
  check(
    header.right.bottom >= 70 && header.left.bottom >= 68,
    `the toolbar's 80 dp group is drawn whole: its bottom faces reach ${header.left.bottom.toFixed(1)} and ${header.right.bottom.toFixed(1)} dp of its 80`,
  );
  check(
    header.right.h >= 31,
    `its cyan face is ${header.right.h.toFixed(1)} dp tall, not cut (34 expected)`,
  );
} finally {
  adb(
    'shell',
    'settings',
    'put',
    'global',
    'animator_duration_scale',
    saved === 'null' ? '1' : saved,
  );
  adb('shell', 'am', 'force-stop', PACKAGE);
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failures.length ? 1 : 0);
