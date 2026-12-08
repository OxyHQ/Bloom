#!/usr/bin/env node
// `FileData.dataURL(of:)` on a real emulator: a 1600 x 1000 JPEG (written from `tests/file-data`'s own image with `sips`, so a macOS
// host) in the app's files is read whole (its own bytes, `data:image/jpeg;base64,`), scaled to 256 across (a JPEG whose longer
// side is 256, read from its start-of-frame marker, and smaller), and a file that is not there gives none.
//
//   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/file-data-device.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 28 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const dir = mkdtempSync(join(tmpdir(), 'file-data-'));
cpSync(join(here, '../tests/file-data'), dir, { recursive: true });
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};
// A photo: the test's own 1600 x 1000 image (a gradient with a checker), as a JPEG.
const source = join(dir, 'photo-source.png');
const photo = join(dir, 'photo.jpg');
run('sips', ['-s', 'format', 'jpeg', source, '--out', photo], dir);
run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
run(
  process.env.GRADLE ?? 'gradle',
  ['--offline', ':app:assembleDebug', '--console=plain', '-q'],
  join(dir, '.bloom/native/android'),
);
adb('install', '-r', join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'));
adb('shell', 'am', 'force-stop', 'so.bloom.filedata');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.filedata/.MainActivity');
await sleep(2500);
// Into the app's own files (run-as: the app is debuggable).
execFileSync(adbPath, ['-s', serial, 'push', photo, '/data/local/tmp/photo.jpg']);
adb(
  'shell',
  "run-as so.bloom.filedata sh -c 'mkdir -p files && cp /data/local/tmp/photo.jpg files/photo.jpg'",
);

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/file-data.xml');
  const xml = adb('shell', 'cat', '/sdcard/file-data.xml');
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
const button = nodes().find((n) => n.text === 'Read' || n.desc === 'Read');
adb('shell', 'input', 'tap', String(Math.round(button.x)), String(Math.round(button.y)));
await sleep(3000);
const all = nodes();
const find = (label) => all.find((x) => x.desc === label)?.text ?? '';
// The texts are the data URL's length and its first 1500 characters (a screen does not lay out a 300 KB string).
const parse = (text) => {
  const at = text.indexOf(' ');
  return { length: Number(text.slice(0, at)), head: text.slice(at + 1) };
};
const whole = parse(find('whole'));
const small = parse(find('small'));
const missing = all.find((n) => n.text === 'none');
const original = readFileSync(photo);
const bytesOf = (head) =>
  Buffer.from(head.slice(head.indexOf(',') + 1, head.length - (head.length % 4)), 'base64');
const base64Length = (bytes) => 4 * Math.ceil(bytes / 3);
check(
  whole.head.startsWith('data:image/jpeg;base64,'),
  'whole is typed image/jpeg although a file: URL has no type (sniffed)',
);
check(
  bytesOf(whole.head).equals(original.subarray(0, bytesOf(whole.head).length)) &&
    whole.length === 'data:image/jpeg;base64,'.length + base64Length(original.length),
  `whole is the file's own bytes (${whole.length} characters for ${original.length} bytes)`,
);
// The JPEG's size from its start-of-frame marker.
function size(bytes) {
  for (let i = 2; i + 9 < bytes.length; ) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = bytes[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)];
    i += 2 + bytes.readUInt16BE(i + 2);
  }
  return [0, 0];
}
const [w, h] = size(bytesOf(small.head));
check(
  small.head.startsWith('data:image/jpeg;base64,') && Math.max(w, h) === 256 && w > h,
  `small is a JPEG whose longer side is 256 (${w} x ${h}), wider than high as 1600 x 1000 is`,
);
check(Math.abs(w / h - 1.6) < 0.02, `in the same proportion (${(w / h).toFixed(3)} against 1.6)`);
check(
  small.length < whole.length / 2,
  `and it is smaller (${small.length} characters of ${whole.length})`,
);
check(Boolean(missing), 'a file that is not there gives none');
adb('shell', 'am', 'force-stop', 'so.bloom.filedata');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
