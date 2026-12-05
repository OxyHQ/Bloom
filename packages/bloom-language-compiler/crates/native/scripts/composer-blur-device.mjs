#!/usr/bin/env node
// The composer pill's frost on a real emulator, against React Native's. The Gemies app's pill (`ComposerPillBase.tsx` over the lens
// engine) frosts what scrolls behind it; this builds `tests/composer-blur` (the same pill in a bottom toolbar over a page of bars in the
// app's green, which scroll behind it), captures the pill, scrolls the page a known distance up and captures again, and measures from the
// two captures (`frost-fit.mjs`): the sharp bars above the pill are the very pixels the pill shows blurred.
//
//   - The width of the blurred end of the bars under the pill, as a gaussian's sigma, against React Native's.
//   - The pill's region against the reference made of the sharp pixels, blurred by React Native's sigma (PSNR), and against the same
//     pixels unblurred and over-blurred: the pill must be closest to React Native's.
//
// React Native's frost, measured on the oracle (`ai.gemies.app.dev` on a 1080x2400 / 420 dpi emulator, the thread of the fixture
// `__fixtures/demo-40` scrolled 418 px so the text under the pill showed sharp above it): sigma 8.5 px = 3.24 dp, by the same fit
// (rms 1.35 of 255) and 8.0 to 9.4 px by the edge of a bubble under the pill. The lens engine's `LENS_FROST.control` of 5 dp is a
// radius, and the platform's blur takes sigma = 0.577 radius + 0.5 px: 8.1 px at this density.
//
// With `--frames` it also scrolls the page and prints the frame times `dumpsys gfxinfo` kept (an emulator draws in software: the figures
// say whether the frost changed the scroll, not how it feels on a phone).
//
//   ANDROID_SERIAL=emulator-5586 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb \
//     node crates/native/scripts/composer-blur-device.mjs [--keep dir] [--frames]
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and an emulator (never a phone in use).
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode, encode } from '../../../scripts/visual-parity/png.mjs';
import {
  cropRegion,
  edgeSigma,
  findShift,
  fitFrost,
  frostedReference,
  psnr,
} from './frost-fit.mjs';

/** React Native's frost sigma on the oracle, in dp (see the header), and how far the native pill may be from it. */
export const RN_SIGMA_DP = 3.24;
export const SIGMA_TOLERANCE_DP = 0.8;

const here = dirname(fileURLToPath(import.meta.url));
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const keep = process.argv.includes('--keep')
  ? process.argv[process.argv.indexOf('--keep') + 1]
  : null;
const adbPath = process.env.ADB ?? 'adb';
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const png = () =>
  execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 });

const dir = mkdtempSync(join(tmpdir(), 'composer-blur-'));
cpSync(join(here, '../tests/composer-blur'), dir, { recursive: true });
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
adb('shell', 'cmd', 'uimode', 'night', 'yes');
adb('shell', 'am', 'force-stop', 'so.bloom.composerblur');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.composerblur/.MainActivity');
await sleep(4500);

const density =
  Number(
    adb('shell', 'wm', 'density')
      .match(/(?:Override|Physical) density: (\d+)/g)
      .pop()
      .match(/(\d+)$/)[1],
  ) / 160;
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const restPng = png();
const rest = decode(restPng);
adb('shell', 'input', 'swipe', '540', '1800', '540', '1200', '600');
await sleep(2800);
const movedPng = png();
const moved = decode(movedPng);
if (keep) {
  writeFileSync(join(dir, 'rest.png'), restPng);
  writeFileSync(join(dir, 'moved.png'), movedPng);
}

// The pill: the glass's bounds, from its place in the accessibility tree.
adb('shell', 'uiautomator', 'dump', '/sdcard/composer-blur.xml');
const xml = adb('shell', 'cat', '/sdcard/composer-blur.xml');
const pill = [...xml.matchAll(/<node ([^>]*)>/g)]
  .map((m) =>
    Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])),
  )
  .map((n) => ({
    text: n.text || n['content-desc'] || '',
    box: n.bounds
      ?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/)
      ?.slice(1)
      .map(Number),
  }))
  .find((n) => n.box && /Ask me|Message/.test(n.text));
check(Boolean(pill), 'the composer is in the accessibility tree');
const [, top, , bottom] = pill?.box ?? [0, rest.height - 200, 0, rest.height - 60];

// The two captures a scroll apart are the same page.
const { shift, rms } = findShift(rest, moved, { left: 60, right: 780, bottom: top - 20 });
check(
  shift > 200 && rms < 1,
  `the second capture is the first scrolled ${shift} px (rms ${rms.toFixed(2)})`,
);

// The edge of a bar: the bars end at a column (their text's width) and the page shows beyond. Under the pill, in the sharp capture
// (a row `shift` above), find a row that crosses that column's step, and read the same row in the pill.
const green = (image, x, y) => image.data[(y * image.width + x) * 4 + 1];
const sigmas = [];
for (let y = top + 30; y < bottom - 30; y += 6) {
  const sharpY = y - shift;
  if (green(moved, 600, sharpY) < 150) continue;
  let edge = 0;
  for (let x = 600; x < 1000; x++)
    if (green(moved, x, sharpY) < 100) {
      edge = x;
      break;
    }
  if (!edge) continue;
  const profile = [];
  for (let x = edge - 45; x <= edge + 45; x++) profile.push(green(rest, x, y));
  const sigma = edgeSigma(profile);
  if (Number.isFinite(sigma)) sigmas.push(sigma);
}
check(sigmas.length >= 4, `${sigmas.length} edges of bars under the pill were measured`);
const sigmaPx = sigmas.reduce((a, b) => a + b, 0) / Math.max(1, sigmas.length);
const sigmaDp = sigmaPx / density;
console.log(
  `frost sigma ${sigmaPx.toFixed(2)} px = ${sigmaDp.toFixed(2)} dp (React Native ${RN_SIGMA_DP} dp; edges ${sigmas.map((s) => s.toFixed(1)).join(' ')})`,
);
check(
  Math.abs(sigmaDp - RN_SIGMA_DP) <= SIGMA_TOLERANCE_DP,
  `the pill's frost is React Native's within ${SIGMA_TOLERANCE_DP} dp (${sigmaDp.toFixed(2)} dp against ${RN_SIGMA_DP})`,
);

// The region against the reference: the sharp pixels, blurred by React Native's sigma. Closest of the three.
const region = { x0: 60, y0: top + 24, x1: 440, y1: bottom - 24 };
const target = cropRegion(rest, region);
const score = (sigma) => {
  const fit = fitFrost(rest, moved, shift, region, { sigmas: [sigma], channels: [1] });
  const reference = frostedReference(moved, shift, region, {
    sigma,
    gains: [undefined, fit.gains[1]],
    offsets: [undefined, fit.offsets[1]],
  });
  // Only the green channel is fitted; compare it alone.
  let sum = 0;
  let n = 0;
  for (let i = 0; i < target.data.length; i += 4) {
    const d = target.data[i + 1] - reference.data[i + 1];
    sum += d * d;
    n++;
  }
  return 10 * Math.log10((255 * 255) / (sum / n));
};
const rnSigma = RN_SIGMA_DP * density;
const atRn = score(rnSigma);
const none = score(0.5);
const double = score(rnSigma * 2);
console.log(
  `PSNR of the pill's green against the sharp page blurred by sigma ${rnSigma.toFixed(1)} px: ${atRn.toFixed(1)} dB (unblurred ${none.toFixed(1)} dB, doubled ${double.toFixed(1)} dB)`,
);
check(
  atRn > none + 3 && atRn > double + 3,
  'the pill is closer to the page blurred as React Native blurs it than to the page unblurred or blurred twice as much',
);
check(atRn >= 22, `the pill matches the reference (${atRn.toFixed(1)} dB, at least 22)`);

if (process.argv.includes('--frames')) {
  adb('shell', 'dumpsys', 'gfxinfo', 'so.bloom.composerblur', 'reset');
  for (let i = 0; i < 12; i++) {
    adb(
      'shell',
      'input',
      'swipe',
      '540',
      i % 2 ? '700' : '1700',
      '540',
      i % 2 ? '1700' : '700',
      '250',
    );
    await sleep(120);
  }
  const info = adb('shell', 'dumpsys', 'gfxinfo', 'so.bloom.composerblur');
  const pick = (name) => info.match(new RegExp(`${name}: ([^\\n]+)`))?.[1];
  console.log(
    `frames: ${pick('Total frames rendered')} rendered, janky ${pick('Janky frames')}; 50th ${pick('50th percentile')}, 90th ${pick('90th percentile')}, 95th ${pick('95th percentile')}, 99th ${pick('99th percentile')}`,
  );
}

console.log(`captures in ${dir}`);
if (!failures.length && !keep) rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
