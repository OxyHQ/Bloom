#!/usr/bin/env node
// The pill composer's states on a real emulator: the placeholder centred at rest, the files waiting to be sent as tiles in the card
// (each with a remove button), the suggestions over the card, and the recording that takes the field's place (cancel, a wave of the
// levels the app hands it, stop and send). The levels are simulated: the test's "Louder" button appends one. Builds `tests/composer-states`.
//
// The toolbar's end is a capsule of two icons, and a green pill while it records.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/composer-states-device.mjs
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
const adb = (...argv) => execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const dir = mkdtempSync(join(tmpdir(), 'composer-states-'));
cpSync(join(here, '../tests/composer-states'), dir, { recursive: true });
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};
run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
run(process.env.GRADLE ?? 'gradle', ['--offline', ':app:assembleDebug', '--console=plain', '-q'], join(dir, '.bloom/native/android'));
adb('install', '-r', join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'));
adb('shell', 'am', 'force-stop', 'so.bloom.composerstates');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.composerstates/.MainActivity');
await sleep(3500);

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/composer-states.xml');
  const xml = adb('shell', 'cat', '/sdcard/composer-states.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    const text = attr.text || attr['content-desc'] || '';
    if (box && text) out.push({ text, x: (+box[1] + +box[3]) / 2, y: (+box[2] + +box[4]) / 2, box: box.slice(1).map(Number) });
  }
  return out;
}
const find = (text) => nodes().find((n) => n.text === text || n.text.startsWith(text));
const exact = (text) => nodes().find((n) => n.text === text);
const tap = (n) => adb('shell', 'input', 'tap', String(Math.round(n.x)), String(Math.round(n.y)));
const shot = () => decode(execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }));
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

// At rest: the tiles and the suggestions, and the placeholder centred between the card's edges.
check(Boolean(find('Remove photo.png')) && Boolean(find('Remove second.png')), 'the files waiting to be sent are tiles with a remove button each');
check(Boolean(find('Compare the images')) && Boolean(find('Extract the text')), 'the suggestions stand over the card');
tap(find('Extract the text'));
await sleep(500);
check(Boolean(find('State: Extract the text')), 'a suggestion runs its handler with the suggestion');
tap(find('Remove photo.png'));
await sleep(600);
check(!find('Remove photo.png') && Boolean(find('Remove second.png')), 'a tile is removed by its button');

// The toolbar's end at rest is a capsule of two icons.
check(Boolean(exact('Voice')) && Boolean(exact('Private')) && !exact('Recording'), 'the toolbar holds a capsule of two icons at rest');

// The placeholder is the lightest ink of the field's row: its extent is found in a screenshot.
{
  const s = shot();
  const mic = find('Voice message');
  const band = [mic.box[1] + 8, mic.box[3] - 8];
  let left = s.width, right = 0;
  for (let y = band[0]; y < band[1]; y++) {
    for (let x = 60; x < mic.box[0] - 10; x++) {
      const at = (y * s.width + x) * 4;
      if (s.data[at] + s.data[at + 1] + s.data[at + 2] < 560) {
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
  }
  const middle = (left + right) / 2;
  const field = (40 + mic.box[0]) / 2;
  check(right > left && Math.abs(middle - field) < 90, `the placeholder is centred in the field at rest (its middle ${Math.round(middle)}, the field's ${Math.round(field)})`);
}

// Recording: the microphone starts it; the row replaces the field; the levels the app feeds are the wave.
tap(find('Voice message'));
await sleep(900);
check(Boolean(find('State: recording')) && Boolean(find('Cancel recording')) && Boolean(find('Stop recording')) && Boolean(find('Send recording')), 'recording shows cancel, stop and send in place of the field');
check(Boolean(find('Remove second.png')), 'the files stay over the recording');
check(Boolean(exact('Recording')) && !exact('Private'), 'the toolbar shows the green recording pill in place of the capsule');
const wave = (s) => {
  const send = find('Cancel recording');
  const stop = find('Stop recording');
  const y0 = send.box[1] + 6, y1 = send.box[3] - 6;
  let tallest = 0;
  for (let x = send.box[2] + 20; x < stop.box[0] - 20; x++) {
    let first = -1, last = -1;
    for (let y = y0; y < y1; y++) {
      const at = (y * s.width + x) * 4;
      if (s.data[at] + s.data[at + 1] + s.data[at + 2] < 600) {
        if (first < 0) first = y;
        last = y;
      }
    }
    if (first >= 0) tallest = Math.max(tallest, last - first + 1);
  }
  return tallest;
};
const quiet = wave(shot());
for (let i = 0; i < 3; i++) {
  tap(find('Louder'));
  await sleep(300);
}
await sleep(500);
const loud = wave(shot());
check(quiet <= 14 && loud >= 40, `no voice is dots and a voice is bars (the wave is ${quiet} px high quiet, ${loud} px loud)`);
tap(find('Stop recording'));
await sleep(700);
check(Boolean(find('State: stopped')) && !find('Stop recording') && Boolean(find('Voice message')), 'stop ends the recording and the field is back');
tap(find('Voice message'));
await sleep(700);
tap(find('Cancel recording'));
await sleep(600);
check(Boolean(find('State: cancelled')), 'cancel ends the recording');
tap(find('Voice message'));
await sleep(700);
tap(find('Send recording'));
await sleep(600);
check(Boolean(find('State: sent')), 'send ends the recording');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
