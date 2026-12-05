#!/usr/bin/env node
// `.frame(maxWidth: "4/5")` on a real emulator: a bubble hugs its content up to four fifths of its parent and the text wraps there; outgoing is on the end side and
// incoming on the start side (each in an `HStack` with a `Spacer`); and it follows the parent as the window changes width (411 dp, then 360 dp, by `wm size`). Builds
// `tests/frame-fraction`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/frame-fraction-device.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'frame-fraction-'));
cpSync(join(here, '../tests/frame-fraction'), dir, { recursive: true });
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
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/frame-fraction.xml');
  const xml = adb('shell', 'cat', '/sdcard/frame-fraction.xml');
  const out = {};
  let root = null;
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (!box) continue;
    const b = box.slice(1).map(Number);
    if (attr['content-desc']) out[attr['content-desc']] = b;
    if (!root && b[2] - b[0] > 100) root = b;
  }
  return { out, root };
}
async function measure(widthPx, density) {
  if (widthPx) adb('shell', 'wm', 'size', `${widthPx}x2400`);
  adb('shell', 'am', 'force-stop', 'so.bloom.framefraction');
  adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.framefraction/.MainActivity');
  await sleep(3500);
  return nodes();
}
const width = (b) => b[2] - b[0];
try {
  const margin = 12;
  for (const [label, px] of [
    ['411 dp', 1080],
    ['360 dp', 945],
  ]) {
    const { out } = await measure(px);
    const dp = (v) => v / 2.625;
    const column = px - 2 * (margin * 2.625);
    const s = out['short-out'],
      l = out['long-out'],
      si = out['short-in'],
      li = out['long-in'],
      pct = out['percent-bound'];
    check(Boolean(s && l && si && li && pct), `${label}: the bubbles are there`);
    check(
      dp(width(s)) < 80,
      `${label}: a bubble of two letters is as wide as its text (${dp(width(s)).toFixed(0)} dp)`,
    );
    check(
      width(s) < column * 0.3 && width(si) < column * 0.5,
      `${label}: a short bubble is short (${width(s)} and ${width(si)} px of a ${column} px column)`,
    );
    check(
      Math.abs(width(l) - column * 0.8) <= 2,
      `${label}: a long bubble is four fifths of its parent (${width(l)} px against ${(column * 0.8).toFixed(0)})`,
    );
    check(
      Math.abs(width(li) - column * 0.8) <= 2,
      `${label}: a long incoming bubble too (${width(li)} px)`,
    );
    check(
      l[3] - l[1] > 4 * 60,
      `${label}: its text wraps onto several lines (${l[3] - l[1]} px high)`,
    );
    check(
      Math.abs(pct[2] - pct[0] - Math.min(column * 0.8, pct[2] - pct[0])) <= 2 &&
        width(pct) <= column * 0.8 + 2,
      `${label}: "80%" bounds the same way (${width(pct)} px)`,
    );
    check(
      Math.abs(l[2] - (px - margin * 2.625)) <= 2,
      `${label}: outgoing sits on the end side (right edge ${l[2]})`,
    );
    check(
      Math.abs(li[0] - margin * 2.625) <= 2,
      `${label}: incoming sits on the start side (left edge ${li[0]})`,
    );
  }
} finally {
  adb('shell', 'wm', 'size', 'reset');
  adb('shell', 'am', 'force-stop', 'so.bloom.framefraction');
}
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
