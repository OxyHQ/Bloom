#!/usr/bin/env node
// The agent avatars on a real emulator (`tests/avatars`): that a conversation's identity, a stack and a row of gemies sit
// where Bloom's layout puts them (each face's box against `computeConversationLayout` and the stack's overlap, +-1 dp); that
// a character moves (its pixels change between frames, at idle and when its reaction is played) and holds still when the
// system's animations are off, in a portrait and in an accessory the preset is not authored with; that a character in
// its own paint reads (the pixels at a face are the colour asked); that the avatar that is also a checkbox is named, a
// checkbox to the accessibility tree, passes a press through until its mark shows and toggles after; and what it costs
// (`dumpsys gfxinfo`, idle and scrolling).
//
//   ANDROID_SERIAL=emulator-5596 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb \
//     node crates/native/scripts/avatars-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and an emulator (never a phone in use). uiautomator waits for
// a screen that is not drawing, so every step that reads the accessibility tree runs with the animations off (the avatars
// are then still); the steps that read pixels run with them on. An emulator's software GPU is far slower than a
// phone's: the frame times it prints are an upper bound (a lone animated avatar takes the 16 ms of an empty frame; the
// screen's thirty are limited by the emulator, not the phone), the counts are exact.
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
const shot = () =>
  decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
const PACKAGE = 'so.bloom.avatars';

const dir = mkdtempSync(join(tmpdir(), 'avatars-'));
cpSync(join(here, '../tests/avatars'), dir, { recursive: true });
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};
if (!process.env.SKIP_BUILD) {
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

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
const dp = (px) => px / density;

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/avatars.xml');
  const xml = adb('shell', 'cat', '/sdcard/avatars.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (box)
      out.push({
        text: attr.text || attr['content-desc'] || '',
        cls: attr.class,
        checkable: attr.checkable === 'true',
        checked: attr.checked === 'true',
        box: box.slice(1).map(Number),
      });
  }
  return out;
}
const center = (n) => [(n.box[0] + n.box[2]) / 2, (n.box[1] + n.box[3]) / 2];
const tap = (n) => adb('shell', 'input', 'tap', ...center(n).map((v) => String(Math.round(v))));
const open = async (animations) => {
  adb('shell', 'settings', 'put', 'global', 'animator_duration_scale', animations ? '1' : '0');
  adb('shell', 'am', 'force-stop', PACKAGE);
  adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`);
  await sleep(animations ? 4000 : 3000);
};
const saved = adb('shell', 'settings', 'get', 'global', 'animator_duration_scale').trim();
const gfx = () => {
  const text = adb('shell', 'dumpsys', 'gfxinfo', PACKAGE);
  const num = (re) => Number(text.match(re)?.[1] ?? Number.NaN);
  return {
    frames: num(/Total frames rendered: (\d+)/),
    p50: num(/50th percentile: (\d+)ms/),
    p90: num(/90th percentile: (\d+)ms/),
  };
};

/** Bloom's `computeConversationLayout`, in dp: each bubble's centre and diameter inside a `size` square. */
function conversation(count, size, ring) {
  const round = (v) => Math.floor(v + 0.5);
  if (count === 1) return [{ cx: size / 2, cy: size / 2, d: size }];
  const at = {
    2: [
      [0, 0],
      [1, 1],
    ],
    3: [
      [0.5, 0],
      [0, 1],
      [1, 1],
    ],
    4: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
  }[count];
  const ratio = { 2: 0.62, 3: 0.55, 4: 0.48 }[count];
  const d = Math.min(size, round(size * ratio) + ring * 2);
  const free = Math.max(0, size - d);
  return at.map(([x, y]) => ({ cx: round(free * x) + d / 2, cy: round(free * y) + d / 2, d }));
}

try {
  // ---- structure, with the animations off
  await open(false);
  let list = nodes();
  const find = (name) => list.find((n) => n.text === name);
  for (const name of [
    'av-pepe',
    'av-mira',
    'av-luna',
    'av-sol',
    'av-noa',
    'av-kai',
    'av-pepe-crown',
    'av-pepe-still',
  ]) {
    const n = find(name);
    const side = n ? dp(n.box[2] - n.box[0]) : 0;
    check(
      Boolean(n) && Math.abs(side - 64) <= 1,
      `${name} is named and 64 dp across (${side.toFixed(1)})`,
    );
  }

  // The conversation identity: each face's box against the layout, +-1 dp. The accessibility tree reports the part of a
  // box that is not covered by the faces in front of it (a face drawn over another's left strip moves that one's left
  // edge), so the sides the faces in front never reach are the ones compared: right and bottom, and all four of the first.
  const sides = (group, face, expected, i, ring) => {
    const left = group.box[0];
    const top = group.box[1];
    const inner = Math.max(1, expected.d - ring * 2);
    const wanted = {
      right: expected.cx + inner / 2,
      bottom: expected.cy + inner / 2,
      left: expected.cx - inner / 2,
      top: expected.cy - inner / 2,
    };
    const got = {
      right: dp(face.box[2] - left),
      bottom: dp(face.box[3] - top),
      left: dp(face.box[0] - left),
      top: dp(face.box[1] - top),
    };
    const compared = i === 0 ? ['right', 'bottom', 'left', 'top'] : ['right', 'bottom'];
    return Math.max(...compared.map((k) => Math.abs(got[k] - wanted[k])));
  };
  for (const [count, group] of [
    [1, 'c1'],
    [2, 'c2'],
    [3, 'c3'],
    [4, 'c4'],
  ]) {
    const box = find(`grp-${group}`);
    if (!box) {
      check(false, `${group}: the group is named`);
      continue;
    }
    const size = 72;
    const ring = count === 1 ? 0 : size >= 40 ? 2 : 1.5;
    const expected = conversation(count, size, ring);
    let worst = 0;
    let found = 0;
    expected.forEach((bubble, i) => {
      const face = find(`${group}-${i}`);
      if (!face) return;
      found++;
      worst = Math.max(worst, sides(box, face, bubble, i, ring));
    });
    check(found === count, `${group}: its ${count} face(s) are named (${found})`);
    check(
      worst <= 1,
      `${group}: every face is where Bloom's layout puts it (worst ${worst.toFixed(2)} dp)`,
    );
  }
  // 5 gemies with `.overflow(.count)`: three faces and a `+2`.
  check(Boolean(find('+2')), 'c5: five gemies with .overflow(.count) show their +2');

  // The stack of 48: each face a third (16) under the one before it, the rings (1 dp) absorbed: a pitch of 30, 46 across.
  const stack = find('grp-stack');
  if (stack) {
    let worst = 0;
    for (let i = 0; i < 5; i++) {
      const face = find(`st-${i}`);
      if (!face) {
        worst = 99;
        continue;
      }
      worst = Math.max(worst, Math.abs(dp(face.box[2] - stack.box[0]) - (i * 30 + 47)));
      if (i === 0) worst = Math.max(worst, Math.abs(dp(face.box[2] - face.box[0]) - 46));
    }
    check(
      worst <= 1,
      `the stack of gemies overlaps a third with a 1 dp ring (worst ${worst.toFixed(2)} dp)`,
    );
  } else check(false, 'the stack is named');
  // The row of 32: the faces a third (11) apart, with no ring.
  const rowGroup = find('grp-row');
  if (rowGroup) {
    let worst = 0;
    for (let i = 0; i < 4; i++) {
      const face = find(`rw-${i}`);
      if (!face) {
        worst = 99;
        continue;
      }
      worst = Math.max(worst, Math.abs(dp(face.box[0] - rowGroup.box[0]) - i * 43));
    }
    check(worst <= 1, `the row of gemies is spaced a third apart (worst ${worst.toFixed(2)} dp)`);
  }

  // ---- selection: a checkbox named by its label, whose press passes through until its mark shows
  const selected = () => nodes().find((n) => n.text.startsWith('Selected:'))?.text ?? '';
  let mira = find('Select Mira');
  check(
    Boolean(mira) && /CheckBox/.test(mira.cls) && mira.checkable && !mira.checked,
    `the avatar is a checkbox named by its label (${mira?.cls}, checkable ${mira?.checkable})`,
  );
  check(selected() === 'Selected: - -', `nothing is selected yet (${selected()})`);
  tap(mira);
  await sleep(600);
  check(
    selected() === 'Selected: - -',
    `a press on a hidden mark goes through, it does not toggle (${selected()})`,
  );
  tap(find('mode') ?? find('Select'));
  await sleep(600);
  list = nodes();
  tap(list.find((n) => n.text === 'Select Mira'));
  await sleep(600);
  list = nodes();
  check(selected() === 'Selected: Mira -', `a press on a showing mark selects (${selected()})`);
  mira = list.find((n) => n.text === 'Select Mira');
  check(mira.checked, 'its accessibility node is checked');
  tap(mira);
  await sleep(600);
  check(selected() === 'Selected: - -', `a second press clears it (${selected()})`);
  // The mark is the character's silhouette: grey while off, the primary colour once on, with a tick.
  const marks = shot();
  const at = (x, y) => {
    const k = (Math.round(y) * marks.width + Math.round(x)) * 4;
    return [marks.data[k], marks.data[k + 1], marks.data[k + 2]];
  };
  const miraNow = nodes().find((n) => n.text === 'Select Mira');
  const [mx, my] = center(miraNow);
  const grey = at(mx - 6 * density, my + 6 * density);
  check(
    Math.abs(grey[0] - grey[2]) < 40 && grey[0] < 200,
    `the unselected mark is the silhouette in the muted colour (rgb ${grey})`,
  );
  adb('shell', 'am', 'force-stop', PACKAGE);

  // ---- motion, with the animations on
  await open(true);
  // The regions to watch, from the structure read above (the screen has not moved).
  const region = (name) => {
    const n = nodes0.find((x) => x.text === name);
    return n.box;
  };
  const nodes0 = list.length ? list : nodes();
  const watch = async (name, seconds, fromFrame) => {
    const [x0, y0, x1, y1] = region(name);
    const samples = [];
    const t0 = Date.now();
    while ((Date.now() - t0) / 1000 < seconds) {
      const s = shot();
      const pixels = [];
      for (let y = y0; y < y1; y += 2)
        for (let x = x0; x < x1; x += 2) {
          const k = (y * s.width + x) * 4;
          pixels.push(s.data[k], s.data[k + 1], s.data[k + 2]);
        }
      samples.push(pixels);
    }
    const changed = (a, b) => {
      let n = 0;
      for (let k = 0; k < a.length; k += 3)
        if (
          Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) >
          60
        )
          n++;
      return n;
    };
    // The rest pose is the one most samples share.
    let rest = samples[0];
    let most = -1;
    for (const candidate of samples) {
      const same = samples.filter((other) => changed(candidate, other) <= 60).length;
      if (same > most) {
        most = same;
        rest = candidate;
      }
    }
    let moved = 0;
    let peak = 0;
    for (const s of samples.slice(fromFrame ?? 0)) {
      const c = changed(s, rest);
      peak = Math.max(peak, c);
      if (c > 60) moved++;
    }
    return { samples: samples.length, moved, peak };
  };
  const idle = await watch('av-pepe', 28);
  check(
    idle.moved >= 2,
    `a character moves at idle: ${idle.moved} of ${idle.samples} frames differ from its rest pose (peak ${idle.peak} px)`,
  );
  const still = await watch('av-pepe-still', 12);
  check(
    still.moved === 0,
    `a portrait holds still (${still.moved} of ${still.samples} frames differ)`,
  );
  const crown = await watch('av-pepe-crown', 12);
  check(
    crown.moved === 0,
    `an accessory the preset is not authored with holds still (${crown.moved} of ${crown.samples})`,
  );
  // The reaction: a press on React plays it at once.
  const reactAt = nodes0.find((n) => n.text === 'react' || n.text === 'React');
  const [rx0, ry0, rx1, ry1] = region('av-pepe');
  const before = shot();
  tap(reactAt);
  const reacted = [];
  const t1 = Date.now();
  while (Date.now() - t1 < 2500) {
    const s = shot();
    let diff = 0;
    for (let y = ry0; y < ry1; y += 2)
      for (let x = rx0; x < rx1; x += 2) {
        const k = (y * s.width + x) * 4;
        if (
          Math.abs(s.data[k] - before.data[k]) +
            Math.abs(s.data[k + 1] - before.data[k + 1]) +
            Math.abs(s.data[k + 2] - before.data[k + 2]) >
          60
        )
          diff++;
      }
    reacted.push(diff);
  }
  check(
    Math.max(...reacted) > 150,
    `the reaction plays on a press (up to ${Math.max(...reacted)} px differ)`,
  );
  // The paint: the pixel at the middle of Mira's body is her pink, Luna's is the custom hex.
  const colours = shot();
  const body = (name) => {
    const b = region(name);
    const x = Math.round((b[0] + b[2]) / 2);
    const y = Math.round(b[1] + (b[3] - b[1]) * 0.78);
    const k = (y * colours.width + x) * 4;
    return [colours.data[k], colours.data[k + 1], colours.data[k + 2]];
  };
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 12);
  check(
    near(body('av-mira'), [0xfa, 0x70, 0xab]),
    `a named colour paints the body (Mira ${body('av-mira')} ~ #fa70ab)`,
  );
  check(
    near(body('av-luna'), [0x03, 0xa9, 0xf4]),
    `an account's colour (a Bloom colour preset's key, 'sky') paints it (Luna ${body('av-luna')} ~ #03a9f4)`,
  );
  check(
    near(body('av-noa'), [0x9a, 0xa0, 0xa6]),
    `a hex bodyColor paints it (Noa ${body('av-noa')} ~ #9aa0a6)`,
  );

  // ---- cost
  adb('shell', 'dumpsys', 'gfxinfo', PACKAGE, 'reset');
  await sleep(8000);
  const animating = gfx();
  console.log(
    `info animating, idle: ${animating.frames} frames in 8 s, 50th ${animating.p50} ms, 90th ${animating.p90} ms`,
  );
  await open(false);
  adb('shell', 'dumpsys', 'gfxinfo', PACKAGE, 'reset');
  await sleep(8000);
  const quiet = gfx();
  check(
    quiet.frames <= 2,
    `with the animations off a screen of avatars draws no frames (${quiet.frames} in 8 s)`,
  );
  const scroll = () => {
    adb('shell', 'dumpsys', 'gfxinfo', PACKAGE, 'reset');
    for (let i = 0; i < 4; i++) {
      adb('shell', 'input', 'swipe', '540', '1800', '540', '600', '350');
      adb('shell', 'input', 'swipe', '540', '600', '540', '1800', '350');
    }
    return gfx();
  };
  const stillScroll = scroll();
  console.log(
    `info scrolling, avatars still: ${stillScroll.frames} frames, 50th ${stillScroll.p50} ms, 90th ${stillScroll.p90} ms`,
  );
  await open(true);
  const movingScroll = scroll();
  console.log(
    `info scrolling, avatars moving: ${movingScroll.frames} frames, 50th ${movingScroll.p50} ms, 90th ${movingScroll.p90} ms`,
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
