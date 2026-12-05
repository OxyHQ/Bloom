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

const here = dirname(fileURLToPath(import.meta.url));
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const adb = (...argv) => execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const dir = mkdtempSync(join(tmpdir(), 'composer-islands-'));
cpSync(join(here, '../tests/composer-islands'), dir, { recursive: true });
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};
run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
run(process.env.GRADLE ?? 'gradle', ['--offline', ':app:assembleDebug', '--console=plain', '-q'], join(dir, '.bloom/native/android'));
adb('install', '-r', join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'));
adb('shell', 'am', 'force-stop', 'so.bloom.composerislands');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.composerislands/.MainActivity');
await sleep(3500);

const density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
const dp = (px) => px / density;
const out = {};
adb('shell', 'uiautomator', 'dump', '/sdcard/composer-islands.xml');
for (const m of adb('shell', 'cat', '/sdcard/composer-islands.xml').matchAll(/<node ([^>]*)>/g)) {
  const attr = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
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
const pill = out['pill-box'], chat = out['chat-box'], addP = out['Add pill'], addC = out['Add chat'], micP = out['Dictate pill'], micC = out['Dictate chat'];
check(Boolean(pill && chat && addP && addC && micP && micC), 'both composers and their controls are on screen');
check(Math.abs(height(pill) - height(chat)) <= 1, `the pill and the islands are as high (${dp(height(pill)).toFixed(1)} and ${dp(height(chat)).toFixed(1)} dp)`);
check(Math.abs(dp(height(pill)) - 52) <= 0.6 && Math.abs(dp(height(chat)) - 52) <= 0.6, 'both are 52 dp high');
check(Math.abs(width(addP) - width(addC)) <= 1 && Math.abs(dp(width(addP)) - 36) <= 0.6, `the leading control is 36 dp in both (${dp(width(addP)).toFixed(1)} and ${dp(width(addC)).toFixed(1)})`);
const insetP = dp(addP[1] - pill[1]), insetC = dp(addC[1] - chat[1]);
check(Math.abs(insetP - 8) <= 0.6 && Math.abs(insetC - 8) <= 0.6, `it sits 8 dp from the top edge in both (${insetP.toFixed(1)} and ${insetC.toFixed(1)})`);
const startP = dp(addP[0] - pill[0]), startC = dp(addC[0] - chat[0]);
check(Math.abs(startP - 8) <= 0.6 && Math.abs(startC - 8) <= 0.6, `and 8 dp from the start edge (${startP.toFixed(1)} and ${startC.toFixed(1)})`);
check(Math.abs(height(micC) - height(chat)) <= 1 && Math.abs(width(micC) - height(chat)) <= 1, `the islands' action is a circle as high as the capsule (${dp(width(micC)).toFixed(1)} x ${dp(height(micC)).toFixed(1)} dp)`);
check(Math.abs(width(micP) - width(addP)) <= 1, `the pill's own mic is the pill's control size (${dp(width(micP)).toFixed(1)} dp)`);
check(chat[2] - micC[2] <= 1, 'the action circle ends at the composer\'s end edge');
adb('shell', 'am', 'force-stop', 'so.bloom.composerislands');
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
