#!/usr/bin/env node
// What the chrome costs while it moves, on a real emulator (`tests/perf-chrome`): a long scroll under a top toolbar and a composer that
// rides the keyboard. Three phases, each reported with `dumpsys gfxinfo` (frames, janky frames, the frame-time percentiles) and the
// recompositions `RecomposeProbe` counted (`log.tag.BloomRecompose`), for the page held in a ScrollView (`scroll`), in a VirtualList (`list`), and a text field with a `KeyboardOverlay` accessory (`overlay`):
//
//   scroll    six flings of the page up and down;
//   keyboard  the keyboard rises on the composer and the field takes five lines of text, so the composer grows;
//   dismiss   the keyboard goes.
//
// A software-rendered emulator gives slow frames, so read the numbers against another build's on the same emulator (the janky count and the
// median), not against a device. `APK` names an apk built earlier (one script run, many builds compared); without it the app is built.
//
//   ANDROID_SERIAL=emulator-5606 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb [APK=a.apk,b.apk] [RUNS=3] node crates/native/scripts/perf-chrome-device.mjs
//
// With several apks, runs alternate between them (a, b, a, b...) so that drift on a shared machine falls on both.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const PACKAGE = 'so.bloom.perfchrome';
const RUNS = Number(process.env.RUNS ?? 3);
const ROUTES = (process.env.ROUTES ?? 'scroll,list,overlay').split(',');

let apks = (process.env.APK ?? '').split(',').filter(Boolean);
if (apks.length === 0) {
  const dir = mkdtempSync(join(tmpdir(), 'perf-chrome-'));
  cpSync(join(here, '../tests/perf-chrome'), dir, { recursive: true });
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
  const out = join(tmpdir(), `perf-chrome-${Date.now()}.apk`);
  copyFileSync(join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'), out);
  rmSync(dir, { recursive: true, force: true });
  apks = [out];
  console.log(`built ${out}`);
}

const density = () => Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160;
const size = () =>
  adb('shell', 'wm', 'size')
    .match(/(\d+)x(\d+)\s*$/m)
    .slice(1)
    .map(Number);

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/perf-chrome.xml');
  const xml = adb('shell', 'cat', '/sdcard/perf-chrome.xml');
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
        box: box.slice(1).map(Number),
      });
  }
  return out;
}

function frames() {
  const text = adb('shell', 'dumpsys', 'gfxinfo', PACKAGE);
  const num = (re) => Number(text.match(re)?.[1] ?? Number.NaN);
  return {
    frames: num(/Total frames rendered: (\d+)/),
    janky: num(/Janky frames: (\d+)/),
    p50: num(/50th percentile: (\d+)ms/),
    p90: num(/90th percentile: (\d+)ms/),
    p95: num(/95th percentile: (\d+)ms/),
    p99: num(/99th percentile: (\d+)ms/),
    slowUi: num(/Number Slow UI thread: (\d+)/),
  };
}
const resetFrames = () => {
  adb('shell', 'dumpsys', 'gfxinfo', PACKAGE, 'reset');
  adb('logcat', '-c');
};
function recompositions() {
  const log = adb('logcat', '-d', '-s', 'BloomRecompose:V');
  const counts = {};
  for (const m of log.matchAll(/BloomRecompose: (\w+)/g)) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
  return counts;
}
const phase = (name) => ({ name, ...frames(), recomposed: recompositions() });

async function once(apk, route) {
  adb('install', '-r', '-g', apk);
  adb('shell', 'setprop', 'log.tag.BloomRecompose', 'VERBOSE');
  adb('shell', 'am', 'force-stop', PACKAGE);
  adb(
    'shell',
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    `parity://${route}`,
    PACKAGE,
  );
  await sleep(4000);
  const [w, h] = size();
  const x = Math.round(w / 2);
  const result = [];

  resetFrames();
  for (let i = 0; i < 6; i++) {
    const [from, to] =
      i % 2 === 0
        ? [Math.round(h * 0.72), Math.round(h * 0.28)]
        : [Math.round(h * 0.28), Math.round(h * 0.72)];
    adb('shell', 'input', 'swipe', String(x), String(from), String(x), String(to), '280');
    await sleep(350);
  }
  await sleep(500);
  result.push(phase('scroll'));

  const field = nodes().find((n) => /EditText/.test(n.cls ?? ''));
  if (!field) throw new Error('no text field to type in');
  resetFrames();
  // A first tap may not focus the field (the page is still settling): tap again until the keyboard is up.
  for (let tries = 0; tries < 4; tries++) {
    adb(
      'shell',
      'input',
      'tap',
      String(Math.round((field.box[0] + field.box[2]) / 2)),
      String(Math.round((field.box[1] + field.box[3]) / 2)),
    );
    await sleep(1500);
    if (/mInputShown=true/.test(adb('shell', 'dumpsys', 'input_method'))) break;
  }
  for (let i = 0; i < 5; i++) {
    adb(
      'shell',
      'input',
      'text',
      'a%sline%sof%stext%sthat%sfills%sthe%scomposer%sfield%sacross%sseveral%slines%s',
    );
    await sleep(300);
  }
  await sleep(600);
  result.push(phase('keyboard'));

  resetFrames();
  adb('shell', 'input', 'keyevent', '4');
  await sleep(1500);
  result.push(phase('dismiss'));
  adb('shell', 'am', 'force-stop', PACKAGE);
  return result;
}

const median = (xs) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length === 0 ? Number.NaN : s[Math.floor(s.length / 2)];
};

const runs = apks.map(() => ROUTES.map(() => []));
for (let r = 0; r < RUNS; r++) {
  for (let i = 0; i < apks.length; i++) {
    for (let k = 0; k < ROUTES.length; k++) {
      runs[i][k].push(await once(apks[i], ROUTES[k]));
      console.log(`run ${r + 1}/${RUNS} of ${basename(apks[i])} on ${ROUTES[k]} done`);
    }
  }
}
const sites = [
  'ScreenChromeBody',
  'TopToolbar',
  'ScrollView',
  'VirtualList',
  'KeyboardOverlayFrame',
  'BackdropRecord',
];
for (let i = 0; i < apks.length; i++) {
  for (let k = 0; k < ROUTES.length; k++) {
    console.log(`\n== ${basename(apks[i])}, page in a ${ROUTES[k]} (median of ${RUNS} runs)`);
    console.log(
      'phase      frames janky  p50  p90  p95  p99  ' +
        sites.map((s) => s.slice(0, 14).padStart(14)).join(' '),
    );
    for (const name of ['scroll', 'keyboard', 'dismiss']) {
      const rows = runs[i][k].map((run) => run.find((p) => p.name === name));
      const f = (k) => median(rows.map((p) => p[k]));
      const c = (s) => median(rows.map((p) => p.recomposed[s] ?? 0));
      console.log(
        `${name.padEnd(10)} ${String(f('frames')).padStart(6)} ${String(f('janky')).padStart(5)} ${String(f('p50')).padStart(4)} ${String(f('p90')).padStart(4)} ${String(f('p95')).padStart(4)} ${String(f('p99')).padStart(4)}  ` +
          sites.map((s) => String(c(s)).padStart(14)).join(' '),
      );
    }
  }
}
console.log(
  `\nraw ${JSON.stringify(runs.map((r) => r.map((route) => route.map((run) => run.map(({ name, frames, janky, p50, recomposed }) => ({ name, frames, janky, p50, recomposed }))))))}`,
);
