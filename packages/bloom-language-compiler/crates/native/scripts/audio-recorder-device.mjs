#!/usr/bin/env node
// `AudioRecorder` on a real emulator: the button of `tests/audio-recorder` asks for the microphone (granted here with `pm grant`), records two
// seconds and stops. The clip is an m4a (`audio/mp4`) of some size and about two seconds, the level stream ran about 25 times a second, and
// the file really is MPEG-4 (its `ftyp` box). The emulator is started with `-no-audio` here, so its microphone is silent: the levels' count
// is checked, not their height (the level maths is a pure function of the amplitude).
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/audio-recorder-device.mjs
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

const dir = mkdtempSync(join(tmpdir(), 'audio-recorder-'));
cpSync(join(here, '../tests/audio-recorder'), dir, { recursive: true });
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
adb('shell', 'pm', 'grant', 'so.bloom.audiorecorder', 'android.permission.RECORD_AUDIO');
adb('shell', 'am', 'force-stop', 'so.bloom.audiorecorder');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.audiorecorder/.MainActivity');
await sleep(2500);

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/audio-recorder.xml');
  const xml = adb('shell', 'cat', '/sdcard/audio-recorder.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (box)
      out.push({
        text: attr.text ?? '',
        desc: attr['content-desc'] ?? '',
        x: (+box[1] + +box[3]) / 2,
        y: (+box[2] + +box[4]) / 2,
      });
  }
  return out;
}
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const button = nodes().find((n) => n.text === 'Record' || n.desc === 'Record');
adb('shell', 'input', 'tap', String(Math.round(button.x)), String(Math.round(button.y)));
await sleep(6000);
const all = nodes();
const read = (label) => all.find((n) => n.desc === label || n.text.startsWith(label))?.text ?? '';
const note = read('Note:');
const levels = Number(read('Levels:').replace(/\D/g, ''));
const clip = read('Clip:')
  .replace(/^Clip: /, '')
  .split(' ');
check(note === 'Note: stopped', `it recorded and stopped (${note})`);
check(
  levels >= 30 && levels <= 80,
  `the level stream ran about 25 times a second for two seconds (${levels} levels)`,
);
const [name, mime, size, duration, url] = clip;
check(
  name?.endsWith('.m4a') && mime === 'audio/mp4',
  `the clip is an m4a, audio/mp4 (${name} ${mime})`,
);
check(Number(size) > 1000, `it holds sound (${size} bytes)`);
check(Math.abs(Number(duration) - 2000) < 600, `it lasts about two seconds (${duration} ms)`);
if (url?.startsWith('file://')) {
  const head = adb('shell', `run-as so.bloom.audiorecorder head -c 12 cache/${name} | od -An -c`);
  check(
    head.replace(/\s+/g, '').includes('ftyp'),
    `the file is MPEG-4 (it has an ftyp box: ${head.replace(/\s+/g, ' ').trim()})`,
  );
}
adb('shell', 'am', 'force-stop', 'so.bloom.audiorecorder');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
