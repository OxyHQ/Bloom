#!/usr/bin/env node
// The pill composer's geometry on a real emulator, against the constants of Bloom's `ComposerPillBase.tsx` (the React Native pill the
// Gemies app took as its model): the folded pill is `compactInputHeight` (52 dp) high; its controls (`controlSize`, 36 dp) are all one
// size and sit `PILL_INSET` (8 dp) from the pill's edge, vertically centred (concentric with its corner); a line typed expands the
// pill (one line of the field and the toolbar's row), the foot staying where it was. Builds `tests/composer-pill`.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/composer-pill-device.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const adb = (...argv) => execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const dir = mkdtempSync(join(tmpdir(), 'composer-pill-'));
cpSync(join(here, '../tests/composer-pill'), dir, { recursive: true });
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};
run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
run(process.env.GRADLE ?? 'gradle', ['--offline', ':app:assembleDebug', '--console=plain', '-q'], join(dir, '.bloom/native/android'));
adb('install', '-r', join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'));
adb('shell', 'am', 'force-stop', 'so.bloom.composerpill');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.composerpill/.MainActivity');
await sleep(3500);

const density = Number(adb('shell', 'wm', 'density').match(/(?:Override|Physical) density: (\d+)/g).pop().match(/(\d+)$/)[1]) / 160;
const dp = (px) => px / density;
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/composer-pill.xml');
  const xml = adb('shell', 'cat', '/sdcard/composer-pill.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    const text = attr.text || attr['content-desc'] || '';
    if (box && text) out.push({ text, box: box.slice(1).map(Number) });
  }
  return out;
}
const find = (text) => nodes().find((n) => n.text === text);
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const near = (a, b, tolerance = 1) => Math.abs(a - b) <= tolerance;

// Folded.
{
  const all = nodes();
  const pill = all.find((n) => n.text === 'Pill');
  const add = all.find((n) => n.text === 'Add');
  const mic = all.find((n) => n.text === 'Dictate');
  const voice = all.find((n) => n.text === 'Voice');
  check(Boolean(pill && add && mic && voice), 'the pill, the add button, the microphone and the voice button are there');
  const height = dp(pill.box[3] - pill.box[1]);
  check(near(height, 52), `the folded pill is 52 dp high (${height.toFixed(1)})`);
  const edges = [add, mic, voice].map((n) => [dp(n.box[2] - n.box[0]), dp(n.box[3] - n.box[1])]);
  check(edges.every(([w, h]) => near(w, 36) && near(h, 36)), `the three controls are 36 dp circles (${edges.map(([w, h]) => `${w.toFixed(1)}x${h.toFixed(1)}`).join(', ')})`);
  for (const [name, n] of [['add', add], ['microphone', mic], ['voice', voice]]) {
    const top = dp(n.box[1] - pill.box[1]);
    const bottom = dp(pill.box[3] - n.box[3]);
    check(near(top, 8) && near(bottom, 8), `the ${name} sits 8 dp from the pill's top and foot (${top.toFixed(1)}, ${bottom.toFixed(1)})`);
  }
  check(near(dp(add.box[0] - pill.box[0]), 8), `the add button sits 8 dp from the pill's start (${dp(add.box[0] - pill.box[0]).toFixed(1)})`);
  check(near(dp(pill.box[2] - voice.box[2]), 8), `the voice button sits 8 dp from the pill's end (${dp(pill.box[2] - voice.box[2]).toFixed(1)})`);
}

// A tap on the field expands the pill: one line of the field and the toolbar's row under it, the foot where it was. (Each uiautomator dump
// takes longer than the 220 ms animation, so the frames between are not sampled here: the height is the compact one (its controls plus
// the inset) interpolated to the expanded one, which `ComposerFocusLayout` computes in one place.)
{
  const pill = find('Pill');
  const foot = pill.box[3];
  adb('shell', 'input', 'tap', String(Math.round((pill.box[0] + pill.box[2]) / 2)), String(Math.round((pill.box[1] + pill.box[3]) / 2)));
  await sleep(900);
  const settled = find('Pill');
  const rest = dp(settled.box[3] - settled.box[1]);
  check(rest >= 52 && rest < 130, `expanded to one line the pill is ${rest.toFixed(1)} dp high (a line of the field and the toolbar's row)`);
  check(near(settled.box[3], foot, 3) || settled.box[3] < foot, `the foot of the pill does not drop (${foot} to ${settled.box[3]})`);
}
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
