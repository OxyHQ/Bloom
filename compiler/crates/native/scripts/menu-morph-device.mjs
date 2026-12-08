#!/usr/bin/env node
// A glass menu is born from the control that opens it, on a real emulator: ONE surface whose rectangle and corner go from the
// trigger's to the menu's (and back when it closes), the rows entering in the second half. It records the screen at a slowed
// animation (`animator_duration_scale` 10: the engine divides its clock by it) and reads the surface's rectangle from every
// frame of the recording (a `uiautomator dump` waits for the UI to be idle, which an animation never is: the frames are the
// recording's). Builds `tests/menu-morph`: a dark page whose triggers and texts are the page's own colour, so the light glass
// is the only light thing in the frames.
//
//   ANDROID_SERIAL=emulator-5582 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb FFMPEG=path/to/ffmpeg \
//     node crates/native/scripts/menu-morph-device.mjs
//
// The same linear interpolation drives every edge of the rectangle, so at each frame all the edges that travel far share ONE
// progress p = (edge - trigger's edge) / (menu's edge - trigger's edge). What is checked, for each menu (below and to the
// right, below and to the left, above, and from a press):
//   * one surface in every frame (one lit region, no drop beside it);
//   * its first rectangle is the trigger's (every edge within p <= 0.15 of it, the trigger being the press's square for a
//     context menu), and no edge ever leaves the hull of the trigger's and the menu's rectangles;
//   * all the edges share one progress (spread <= 0.08) which only grows (closing: only shrinks), with no jump between frames;
//   * the last rectangle is the menu's, a stable one whose rows are where the accessibility tree says;
//   * the rows' ink appears in the second half of the way (p >= 0.4) and the closing returns to the trigger (p <= 0.15).
//
// Not part of `cargo test`: it needs the Android SDK, Gradle, ffmpeg and an emulator (never a phone in use). `KEEP=dir` keeps
// the recordings and a table of the rectangles per frame.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const keep = process.env.KEEP;
if (keep) mkdirSync(keep, { recursive: true });

const dir = mkdtempSync(join(tmpdir(), 'menu-morph-'));
cpSync(join(here, '../tests/menu-morph'), dir, { recursive: true });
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
const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
const [width, height] = adb('shell', 'wm', 'size')
  .match(/(\d+)x(\d+)\s*$/m)
  .slice(1)
  .map(Number);
const dp = (px) => px / density;
const previousScale = adb('shell', 'settings', 'get', 'global', 'animator_duration_scale').trim();

/** The bounds of every node of the accessibility tree, in px. */
function boxes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/menu-morph.xml');
  const xml = adb('shell', 'cat', '/sdcard/menu-morph.xml');
  return [...xml.matchAll(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].map((m) =>
    m.slice(1).map(Number),
  );
}

/** The accessibility tree's nodes: text or description and bounds in px. */
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/menu-morph.xml');
  const xml = adb('shell', 'cat', '/sdcard/menu-morph.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const text = attr.text || attr['content-desc'];
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (text && box) out.push({ text, box: box.slice(1).map(Number) });
  }
  return out;
}
const find = (text) => nodes().find((n) => n.text === text || n.text.startsWith(text));

function start() {
  adb('shell', 'am', 'force-stop', 'so.bloom.menumorph');
  adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.menumorph/.MainActivity');
}

/** Records the screen for `seconds`, running `script` meanwhile; the frames come back as luminance, `fps` a second. */
async function record(name, seconds, fps, script) {
  adb('shell', 'rm', '-f', '/sdcard/menu-morph.mp4');
  const recorder = spawn(
    adbPath,
    [
      '-s',
      serial,
      'shell',
      'screenrecord',
      '--time-limit',
      String(seconds),
      '--bit-rate',
      '8000000',
      '/sdcard/menu-morph.mp4',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const ended = new Promise((done) =>
    recorder.on('exit', (code) => {
      if (code !== 0) console.log(`screenrecord ended with ${code}`);
      done();
    }),
  );
  await sleep(1200);
  await script();
  await ended;
  await sleep(500);
  const file = join(keep ?? dir, `${name}.mp4`);
  adb('pull', '/sdcard/menu-morph.mp4', file);
  const raw = execFileSync(
    ffmpeg,
    ['-v', 'error', '-i', file, '-vf', `fps=${fps}`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'],
    { maxBuffer: 2 ** 31 - 1 },
  );
  const size = width * height;
  const frames = [];
  for (let at = 0; at + size <= raw.length; at += size) frames.push(raw.subarray(at, at + size));
  // The recorder's last frames are the stop's, not the menu's.
  return frames.slice(0, -2);
}

// What is lit: 2 px blocks whose mean luminance is above the page's (the menu's glass is light on the dark page), minus what
// is lit before anything opens (the select's pill). The surface is the biggest connected lit region.
const Block = 2;
const Lit = 140;
const bw = Math.floor(width / Block);
const bh = Math.floor(height / Block);
function lit(frame) {
  const out = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const at = y * Block * width + x * Block;
      const mean = (frame[at] + frame[at + 1] + frame[at + width] + frame[at + width + 1]) / 4;
      out[y * bw + x] = mean > Lit ? 1 : 0;
    }
  }
  return out;
}
function dilate(mask, by) {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      if (!mask[y * bw + x]) continue;
      for (let dy = -by; dy <= by; dy++) {
        for (let dx = -by; dx <= by; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) out[yy * bw + xx] = 1;
        }
      }
    }
  }
  return out;
}
/** The lit regions, as rectangles in px (the status bar's strip and the gesture bar's line are not looked at). */
function regions(mask) {
  const seen = new Uint8Array(mask.length);
  const found = [];
  const top = Math.ceil(120 / Block);
  const bottom = Math.floor((height - 40) / Block);
  for (let start = top * bw; start < bottom * bw; start++) {
    if (!mask[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let area = 0;
    let [x0, y0, x1, y1] = [bw, bh, 0, 0];
    while (stack.length) {
      const at = stack.pop();
      const x = at % bw;
      const y = (at - x) / bw;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy < top || yy >= bottom || xx < 0 || xx >= bw) continue;
          const next = yy * bw + xx;
          if (mask[next] && !seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
      }
    }
    if (area >= 40)
      found.push({ area, box: [x0 * Block, y0 * Block, (x1 + 1) * Block, (y1 + 1) * Block] });
  }
  return found;
}
/** Dark ink inside a rectangle (the rows' text and glyphs), away from its rounded corners. */
function ink(frame, [x0, y0, x1, y1]) {
  const inset = Math.round(14 * density);
  let n = 0;
  for (let y = y0 + inset; y < y1 - inset; y++) {
    for (let x = x0 + inset; x < x1 - inset; x++) if (frame[y * width + x] < 110) n++;
  }
  return n;
}

/** One menu: where its trigger is, how it opens and closes, and what its rows are called. */
async function scenario({ name, trigger, openWith, rows, fromPress = false }) {
  if (process.env.ONLY && process.env.ONLY !== name) return;
  start();
  await sleep(2500);
  adb('shell', 'settings', 'put', 'global', 'animator_duration_scale', '10');
  const rowText = rows[0];
  let rowBoxes = [];
  const rowsOnScreen = () => {
    const onScreen = nodes();
    return rows.map((row) => onScreen.find((n) => n.text === row || n.text.startsWith(row))?.box);
  };
  const frames = await record(name, 120, 5, async () => {
    await openWith();
    // Until the rows stand still (a dump of the screen waits for the UI to be idle, so the animation is over when it answers).
    let previous = '';
    for (let tries = 0; tries < 12; tries++) {
      rowBoxes = rowsOnScreen();
      const now = JSON.stringify(rowBoxes);
      if (now === previous && rowBoxes.every(Boolean)) break;
      previous = now;
      await sleep(1500);
    }
    await sleep(1500);
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    // Until the rows are gone, and a little longer: the surface is still folding into the trigger.
    for (let tries = 0; tries < 20 && rowsOnScreen().some(Boolean); tries++) await sleep(1000);
    await sleep(8000);
    adb('shell', 'pkill', '-INT', 'screenrecord');
  });
  adb(
    'shell',
    'settings',
    'put',
    'global',
    'animator_duration_scale',
    previousScale === 'null' ? '1' : previousScale,
  );
  console.log(`\n${name}: ${frames.length} frames`);

  const baseline = dilate(lit(frames[0]), 3);
  const seen = frames.map((frame, index) => {
    const mask = lit(frame);
    for (let i = 0; i < mask.length; i++) if (baseline[i]) mask[i] = 0;
    // The counters of a glyph (the inside of a "D") are lit regions of their own, inside the surface's: not another surface.
    const found = regions(mask).sort((a, b) => b.area - a.area);
    const main = found[0];
    const inside = (r) =>
      main &&
      r.box[0] >= main.box[0] - 2 &&
      r.box[1] >= main.box[1] - 2 &&
      r.box[2] <= main.box[2] + 2 &&
      r.box[3] <= main.box[3] + 2;
    // A stray few blocks (the gesture's arrow on Back) is not a surface either: a second surface is one worth a twentieth of the first.
    const all = found.filter((r, i) => i === 0 || (!inside(r) && main && r.area >= main.area / 20));
    return { index, frame, all, main };
  });
  const present = seen.filter((s) => s.main);
  check(present.length >= 12, `${name}: the menu is on screen for ${present.length} frames`);
  if (present.length < 12) return;
  const first = present[0].index;
  const maxArea = Math.max(...present.map((s) => s.main.area));
  const full = present.filter((s) => s.main.area >= maxArea * 0.995);
  const openEnd = full[0].index;
  const closeStart = full[full.length - 1].index;
  const menu = full[Math.floor(full.length / 2)].main.box;
  const opening = present.filter((s) => s.index >= first && s.index <= openEnd);
  const closing = present.filter((s) => s.index >= closeStart);
  if (keep) {
    const table = present
      .map(
        (s) =>
          `${s.index}\t${s.main.box.map((v) => dp(v).toFixed(1)).join('\t')}\tregions ${s.all.length}`,
      )
      .join('\n');
    writeFileSync(join(keep, `${name}.tsv`), `frame\tleft\ttop\tright\tbottom (dp)\n${table}\n`);
  }

  console.log(
    `     trigger ${trigger.map((v) => dp(v).toFixed(1)).join(' ')} dp, menu ${menu.map((v) => dp(v).toFixed(1)).join(' ')} dp`,
  );
  check(
    present.every((s) => s.all.length === 1),
    `${name}: one surface in every frame (no drop beside it)`,
  );
  // The trigger's rectangle in px; progress of an edge between it and the menu's.
  const edges = [0, 1, 2, 3];
  const travel = edges.map((e) => menu[e] - trigger[e]);
  const far = edges.filter((e) => Math.abs(dp(travel[e])) > 40);
  const progress = (box) => far.map((e) => (box[e] - trigger[e]) / travel[e]);
  const ps = (s) => progress(s.main.box);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const spread = (s) => Math.max(...ps(s)) - Math.min(...ps(s));

  const p0 = mean(ps(opening[0]));
  check(
    p0 <= 0.15 && p0 >= -0.05,
    `${name}: the first rectangle is the trigger's (progress ${p0.toFixed(2)})`,
  );
  // Where the glass is a few percent of the way it is still fading in (or out): its edge is not one a threshold can read.
  const readable = (s) => mean(ps(s)) >= 0.08;
  const slack = 3 * density;
  const outside = present.filter(readable).filter((s) =>
    edges.some((e) => {
      const lo = Math.min(trigger[e], menu[e]) - slack;
      const hi = Math.max(trigger[e], menu[e]) + slack;
      return s.main.box[e] < lo || s.main.box[e] > hi;
    }),
  );
  check(
    outside.length === 0,
    `${name}: no edge leaves the trigger-to-menu hull (${outside.length} frames outside)`,
  );
  const worst = Math.max(...opening.concat(closing).filter(readable).map(spread));
  check(
    worst <= 0.08,
    `${name}: every edge shares one progress (worst spread ${worst.toFixed(3)})`,
  );
  const open = opening.filter(readable).map((s) => mean(ps(s)));
  const close = closing.filter(readable).map((s) => mean(ps(s)));
  const rising = open.every((p, i) => i === 0 || p >= open[i - 1] - 0.03);
  const falling = close.every((p, i) => i === 0 || p <= close[i - 1] + 0.03);
  check(rising, `${name}: opening only grows`);
  check(falling, `${name}: closing only shrinks`);
  const jump = Math.max(
    ...open.slice(1).map((p, i) => p - open[i]),
    ...close.slice(1).map((p, i) => close[i] - p),
  );
  check(
    jump <= 0.3,
    `${name}: no jump between frames (largest step ${jump.toFixed(2)} of the way)`,
  );

  const stable =
    full.length >= 3 && full.every((s) => s.main.box.every((v, e) => Math.abs(v - menu[e]) <= 2));
  check(stable, `${name}: the last rectangle is one stable rectangle (${full.length} frames)`);
  const inside =
    rowBoxes.length === rows.length &&
    rowBoxes.every(Boolean) &&
    rowBoxes.every(
      (b) =>
        b[0] >= menu[0] - 2 && b[1] >= menu[1] - 2 && b[2] <= menu[2] + 2 && b[3] <= menu[3] + 2,
    );
  check(inside, `${name}: the rows (${rows.join(', ')}) are inside the menu's rectangle`);
  if (!fromPress) {
    const gap = [dp(trigger[1] - menu[3]), dp(menu[1] - trigger[3])].filter((v) => v > -1);
    check(
      gap.length > 0 && Math.min(...gap) <= 12,
      `${name}: the menu sits ${Math.min(...gap).toFixed(0)} dp from its trigger`,
    );
  }

  // The rows: the dark ink inside the surface, against what is there at its start (the trigger's own glyph).
  const base = ink(opening[0].frame, opening[0].main.box);
  const withInk = opening.find((s) => ink(s.frame, s.main.box) > base + 600);
  const inkAt = withInk ? mean(ps(withInk)) : NaN;
  check(
    Boolean(withInk) && inkAt >= 0.4,
    `${name}: the rows come in over the second half (first ink at progress ${inkAt.toFixed(2)})`,
  );
  const end = mean(ps(closing[closing.length - 1]));
  check(
    end <= 0.15,
    `${name}: closing folds back into the trigger (last progress ${end.toFixed(2)})`,
  );
  void rowText;
}

try {
  start();
  await sleep(3000);
  const box = (text) => {
    const found = find(text);
    if (!found) throw new Error(`no node "${text}" on the page`);
    return found.box;
  };
  const centre = ([x0, y0, x1, y1]) => [Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2)];
  const downStart = box('Down start');
  const downEnd = box('Down end');
  const upEnd = box('Up end');
  const held = box('Press and hold');
  const tap = (b) => adb('shell', 'input', 'tap', ...centre(b).map(String));

  await scenario({
    name: 'below-start',
    trigger: downStart,
    openWith: () => tap(downStart),
    rows: ['Files', 'Share'],
  });
  await scenario({
    name: 'below-end',
    trigger: downEnd,
    openWith: () => tap(downEnd),
    rows: ['Rename', 'Delete'],
  });
  await scenario({
    name: 'above-end',
    trigger: upEnd,
    openWith: () => tap(upEnd),
    rows: ['Archive', 'Mute', 'Pin'],
  });
  // A context menu grows out of the press: a square of 44 dp round the finger, kept inside the view.
  const [px, py] = centre(held);
  // The view the menu is anchored to is the smallest node round the text that is bigger than it (its padding).
  const area = ([x0, y0, x1, y1]) => (x1 - x0) * (y1 - y0);
  const view = boxes()
    .filter(
      (b) =>
        b[0] <= held[0] &&
        b[1] <= held[1] &&
        b[2] >= held[2] &&
        b[3] >= held[3] &&
        area(b) > area(held) * 1.5,
    )
    .sort((a, b) => area(a) - area(b))[0];
  const half = Math.round(22 * density);
  const square = [
    Math.max(px - half, view[0]),
    Math.max(py - half, view[1]),
    Math.min(px + half, view[2]),
    Math.min(py + half, view[3]),
  ];
  await scenario({
    name: 'press',
    trigger: square,
    openWith: () =>
      adb('shell', 'input', 'swipe', String(px), String(py), String(px), String(py), '560'),
    rows: ['Copy', 'Reply'],
    fromPress: true,
  });
} finally {
  adb(
    'shell',
    'settings',
    'put',
    'global',
    'animator_duration_scale',
    previousScale === 'null' ? '1' : previousScale,
  );
  if (!keep) rmSync(dir, { recursive: true, force: true });
}
process.exit(failures.length ? 1 : 0);
