#!/usr/bin/env node
// `toast(…)` on a real emulator (`ui/Toast.kt`), the twin of `crates/bloomc/scripts/toast-chrome.mjs`: a plain toast shows its title and
// closes by itself after 3 seconds, an error shows its description, an `id` replaces the toast on screen, five calls draw one toast with
// its content (the ones behind are slivers), `toast.dismiss()` takes every toast away, and an `action:` shows its button, which runs
// its `onAction:` and takes the toast away. Builds `tests/toast`.
//
//   ANDROID_SERIAL=emulator-5640 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/toast-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and a device (an emulator of your own, never a phone in use).
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync } from 'node:fs';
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
const PACKAGE = 'so.bloom.toasts';

if (!process.env.APK) {
  const dir = mkdtempSync(join(tmpdir(), 'toast-'));
  cpSync(join(here, '../tests/toast'), dir, { recursive: true });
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
  process.env.APK = join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk');
}
adb('install', '-r', process.env.APK);

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

/** The accessibility tree's texts (or descriptions) with the middle of their bounds. */
function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/toasts.xml');
  const xml = adb('shell', 'cat', '/sdcard/toasts.xml');
  const out = [];
  for (const match of xml.matchAll(/<node [^>]*>/g)) {
    const text =
      match[0].match(/ text="([^"]*)"/)?.[1] || match[0].match(/content-desc="([^"]*)"/)?.[1];
    const b = match[0].match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (!text || !b) continue;
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    out.push({
      text: text.replaceAll('&apos;', "'"),
      x: Math.round((x1 + x2) / 2),
      y: Math.round((y1 + y2) / 2),
      top: y1,
      bottom: y2,
    });
  }
  return out;
}
const has = (text) => nodes().some((n) => n.text === text);
/** Every text on screen, for a failure's message. */
const seen = () =>
  nodes()
    .map((n) => n.text)
    .join(' | ');
/** Taps the button named `text`, scrolling the page up to find it (the buttons are in a scroll; the composer covers the bottom). */
async function tap(text, { inToast = false } = {}) {
  for (let i = 0; i < 10; i += 1) {
    const node = nodes().find(
      (n) => n.text === text && (inToast || (n.top > 250 && n.bottom < 1900)),
    );
    if (node) {
      adb('shell', 'input', 'tap', String(node.x), String(node.y));
      await sleep(250);
      return;
    }
    // The toast is above the composer, over the buttons: scroll from the top part of the page.
    adb('shell', 'input', 'swipe', '540', '1100', '540', '600', '300');
    await sleep(350);
  }
  throw new Error(`no "${text}" button`);
}
async function top() {
  for (let i = 0; i < 6; i += 1) {
    adb('shell', 'input', 'swipe', '540', '600', '540', '1400', '250');
    await sleep(200);
  }
}
const waitFor = async (read, ms = 5000) => {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (read()) return true;
    await sleep(250);
  }
  return false;
};

adb('shell', 'am', 'force-stop', PACKAGE);
adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`);
await sleep(4000);

await tap('Save');
check(await waitFor(() => has('Saved')), 'a toast shows its title');
await sleep(3800);
check(!has('Saved'), 'and closes by itself after 3 seconds');

await tap('Fail');
check(
  await waitFor(() => has("Couldn't save") && has('Try again later')),
  'an error shows its description',
);
await tap('Dismiss all');
check(await waitFor(() => !has("Couldn't save")), 'toast.dismiss() takes it away');

await tap('Plain id');
await tap('Plain replaced');
await sleep(500);
check(has('Second') && !has('First'), 'an id replaces the toast on screen');
await tap('Dismiss all');

await tap('Upload');
await sleep(3800);
check(has('Uploading…'), 'a loading toast stays past 3 seconds');
await tap('Uploaded');
await sleep(500);
check(has('Uploaded') && !has('Uploading…'), 'success replaces loading');
await tap('Dismiss all');
await sleep(500);

await tap('Many');
await sleep(600);
const stack = nodes().map((n) => n.text);
check(
  stack.includes('Five') && !['One', 'Two', 'Three', 'Four'].some((t) => stack.includes(t)),
  `five calls draw the newest toast with its content, the others are slivers (${stack.join(' | ')})`,
);
await tap('Dismiss all');
await sleep(500);

await tap('Delete');
check(
  await waitFor(() => {
    const on = nodes().map((n) => n.text);
    return on.includes('Deleted') && on.includes('Undo');
  }),
  `an action draws its button (${seen()})`,
);
await tap('Undo', { inToast: true });
await sleep(600);
check(!has('Deleted'), 'the action takes the toast away');
await top();
check(has('Undone 1'), 'and ran its onAction');

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
