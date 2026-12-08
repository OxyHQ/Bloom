#!/usr/bin/env node
// The files an app packs, on a real emulator: `App(fonts:)` puts Bloom's faces in the app's assets and the text is drawn
// in them (the headline in the display face, the rest in Inter), `App(resources:)` puts an image there and `Image("pepe")`
// draws it by its name. It builds `tests/app-files` twice, without the fonts and with them, and compares what is drawn.
//
//   ANDROID_SERIAL=emulator-5574 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb \
//     node crates/native/scripts/app-files-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and an emulator (never a phone in use).
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode, encode } from '../../../scripts/visual-parity/png.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fonts = join(here, '../../../../bloom-language/assets/fonts');
const serial = process.env.ANDROID_SERIAL;
if (!serial) throw new Error('name an emulator in ANDROID_SERIAL (never a phone in use)');
const adbPath = process.env.ADB ?? 'adb';
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const shot = () =>
  decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};

const dir = mkdtempSync(join(tmpdir(), 'app-files-'));
cpSync(join(here, '../tests/app-files'), dir, { recursive: true });
mkdirSync(join(dir, 'Resources/Fonts'), { recursive: true });
mkdirSync(join(dir, 'Resources/Images'), { recursive: true });
for (const file of ['InterVariable.ttf', 'BlomusModernus-Regular.ttf', 'BlomusModernus-Bold.ttf']) {
  copyFileSync(join(fonts, file), join(dir, 'Resources/Fonts', file));
}
// A 64 px square of magenta.
const square = {
  width: 64,
  height: 64,
  data: new Uint8Array(64 * 64 * 4).map((_, i) => (i % 4 === 1 ? 0 : 255)),
};
writeFileSync(join(dir, 'Resources/Images/pepe.png'), encode(square));

const manifest = (packed) => `let package = Package(
  name: "Files",
  platforms: [.iOS(17), .android(26), .web],
  dependencies: [
    .package("Bloom", from: "24.5.0"),
  ],
  app: App(id: "so.bloom.files", version: "0.1.0", build: 1, displayName: "Files", schemes: ["files"]${packed}),
  targets: [
    .app("Files"),
  ]
)
`;
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
async function capture(packed) {
  writeFileSync(join(dir, 'Package.bloom'), manifest(packed));
  run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
  const android = join(dir, '.bloom/native/android');
  run(
    process.env.GRADLE ?? 'gradle',
    ['--offline', ':app:assembleDebug', '--console=plain', '-q'],
    android,
  );
  const apk = join(android, 'app/build/outputs/apk/debug/app-debug.apk');
  adb('install', '-r', apk);
  adb('shell', 'am', 'force-stop', 'so.bloom.files');
  adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.files/.MainActivity');
  await sleep(3500);
  return { image: shot(), apk };
}
const ink = (image) => {
  // The columns holding any text pixel (darker than the page) in the headline's lower rows, below the status bar's own text.
  const background = [image.data[0], image.data[1], image.data[2]];
  let first = image.width;
  let last = 0;
  for (let y = Math.round(image.height * 0.04); y < Math.round(image.height * 0.058); y++) {
    for (let x = 0; x < image.width; x++) {
      const k = (y * image.width + x) * 4;
      if (
        Math.abs(image.data[k] - background[0]) +
          Math.abs(image.data[k + 1] - background[1]) +
          Math.abs(image.data[k + 2] - background[2]) >
        120
      ) {
        first = Math.min(first, x);
        last = Math.max(last, x);
      }
    }
  }
  return { first, last, width: last - first };
};
const plain = await capture('');
const packed = await capture(
  ', fonts: ["Resources/Fonts/InterVariable.ttf", "Resources/Fonts/BlomusModernus-Regular.ttf", "Resources/Fonts/BlomusModernus-Bold.ttf"], resources: ["Resources/Images/pepe.png"]',
);
const listing = execFileSync('unzip', ['-l', packed.apk], { encoding: 'utf8', maxBuffer: 1 << 26 });
check(
  /assets\/fonts\/InterVariable\.ttf/.test(listing) &&
    /assets\/fonts\/BlomusModernus-Bold\.ttf/.test(listing),
  "the declared fonts are in the APK's assets",
);
check(/assets\/resources\/pepe\.png/.test(listing), "the declared image is in the APK's assets");
const a = ink(plain.image);
const b = ink(packed.image);
console.log(`     headline ink without the fonts ${a.width} px wide, with them ${b.width} px`);
check(
  a.width > 0 && b.width > 0 && Math.abs(a.width - b.width) > 8,
  "the headline is drawn in the packed face (its width is not the system's)",
);
let magenta = 0;
for (let i = 0; i < packed.image.data.length; i += 4) {
  if (packed.image.data[i] > 230 && packed.image.data[i + 1] < 40 && packed.image.data[i + 2] > 230)
    magenta++;
}
check(magenta > 96 * 96 * 4 * 0.5, 'Image("pepe") draws the packed image');
let none = 0;
for (let i = 0; i < plain.image.data.length; i += 4) {
  if (plain.image.data[i] > 230 && plain.image.data[i + 1] < 40 && plain.image.data[i + 2] > 230)
    none++;
}
check(none === 0, 'without the declaration the same name draws nothing');
if (!failures.length) rmSync(dir, { recursive: true, force: true });
else console.log(`kept ${dir}`);
process.exit(failures.length ? 1 : 0);
