#!/usr/bin/env node
// Photos in a message bubble on a real emulator, against React Native's `ImageMessage`, `MediaAlbum` and `MessageBubble`'s `mediaFit`
// (`src/message-media`, `src/message-bubble`): a photo of 1.4 to 1 fitted into 260 by 320 dp (`fitMedia`), the album's cells packed to
// the frame exactly (`albumLayout`: [1, 2] for three, [3, 3, 4] for ten, the last cell "+2" of twelve), a photo bled to the bubble's edge
// (`.mediaFit(.bleed)`, the bubble's own corner), inset in its padding with the corner concentric with the bubble's (`.inset`), and with no
// bubble at all (`.bare`). The photos are PNGs this makes and puts in the app's files directory (`file:` URLs), and a packed image.
// Builds `tests/message-media`.
//
//   ANDROID_SERIAL=emulator-5586 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/message-media-device.mjs [--keep]
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode, encode } from '../../../scripts/visual-parity/png.mjs';

const here = dirname(fileURLToPath(import.meta.url));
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

const dir = mkdtempSync(join(tmpdir(), 'message-media-'));
cpSync(join(here, '../tests/message-media'), dir, { recursive: true });
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};

// The photos: a colour each (orange 2:1, blue 1:2, magenta 1:1) so a cell says which source it drew.
const colours = {
  landscape: [255, 128, 0, 400, 200],
  portrait: [0, 90, 255, 200, 400],
  square: [230, 0, 200, 300, 300],
};
for (const [name, [r, g, b, width, height]] of Object.entries(colours)) {
  const image = { width, height, data: new Uint8Array(width * height * 4) };
  for (let i = 0; i < width * height; i++) image.data.set([r, g, b, 255], i * 4);
  writeFileSync(join(dir, `${name}.png`), Buffer.from(encode(image)));
}

run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
run(
  process.env.GRADLE ?? 'gradle',
  ['--offline', ':app:assembleDebug', '--console=plain', '-q'],
  join(dir, '.bloom/native/android'),
);
adb('install', '-r', join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'));
adb('shell', 'am', 'force-stop', 'so.bloom.messagemedia');
for (const name of Object.keys(colours)) {
  execFileSync(adbPath, [
    '-s',
    serial,
    'push',
    join(dir, `${name}.png`),
    `/data/local/tmp/${name}.png`,
  ]);
}
adb(
  'shell',
  "run-as so.bloom.messagemedia sh -c 'mkdir -p files && cp /data/local/tmp/landscape.png /data/local/tmp/portrait.png /data/local/tmp/square.png files/'",
);
adb('shell', 'cmd', 'uimode', 'night', 'yes');
adb('shell', 'am', 'start', '-W', '-n', 'so.bloom.messagemedia/.MainActivity');
await sleep(4500);

const density =
  Number(
    adb('shell', 'wm', 'density')
      .match(/(?:Override|Physical) density: (\d+)/g)
      .pop()
      .match(/(\d+)$/)[1],
  ) / 160;
const dp = (px) => px / density;
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const near = (a, b, tolerance = 1.5) => Math.abs(a - b) <= tolerance;

function nodes() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/message-media.xml');
  const xml = adb('shell', 'cat', '/sdcard/message-media.xml');
  const out = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const attr = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    const box = attr.bounds?.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    const text = attr.text || attr['content-desc'] || '';
    if (box && text) out.push({ text, box: box.slice(1).map(Number) });
  }
  return out;
}
const size = (n) => ({ w: dp(n.box[2] - n.box[0]), h: dp(n.box[3] - n.box[1]) });
const pixel = (image, x, y) => {
  const k = (Math.round(y) * image.width + Math.round(x)) * 4;
  return [image.data[k], image.data[k + 1], image.data[k + 2]];
};
const is = (px, [r, g, b], tolerance = 40) =>
  Math.abs(px[0] - r) + Math.abs(px[1] - g) + Math.abs(px[2] - b) <= tolerance;

// The first screen: the bled photo with its caption, the inset portrait.
await sleep(500);
let screen = shot();
let all = nodes();
{
  const bubble = all.find((n) => n.text === 'bleed');
  const photo = all.find(
    (n) => n.text === 'Photo' && bubble && n.box[1] >= bubble.box[1] && n.box[3] <= bubble.box[3],
  );
  check(Boolean(bubble && photo), 'the bled bubble and its photo are there');
  if (bubble && photo) {
    const s = size(photo);
    check(
      near(s.w, 260) && near(s.h, 186),
      `a 1.4 photo is fitted to 260 x 186 dp (${s.w.toFixed(1)} x ${s.h.toFixed(1)})`,
    );
    // `.label` names the row (the whole width); an outgoing bubble ends where the row does, and nothing of it sticks out of the photo's width.
    check(
      near(dp(bubble.box[2] - photo.box[2]), 0) && near(dp(photo.box[1] - bubble.box[1]), 0),
      "the bled photo ends at the bubble's end and starts at its top (no padding)",
    );
    const left = pixel(screen, photo.box[0] - 4, (photo.box[1] + photo.box[3]) / 2);
    check(
      !is(left, [255, 128, 0], 120) &&
        near(dp(bubble.box[3] - bubble.box[1]), dp(photo.box[3] - photo.box[1]) + 40, 20),
      'the bubble is no wider than the photo (nothing of its fill beside it)',
    );
    check(
      photo.box[3] < bubble.box[3] - 20 * density,
      'the caption sits under the photo, in the bubble',
    );
    const centre = pixel(
      screen,
      (photo.box[0] + photo.box[2]) / 2,
      (photo.box[1] + photo.box[3]) / 2,
    );
    check(is(centre, [255, 128, 0]), `the file: photo is drawn (${centre.join(',')})`);
    // The bubble clips the photo to its own corner: the pixel at the very corner is the page's, 18 dp in is the photo's.
    const corner = pixel(screen, photo.box[0] + 1, photo.box[1] + 1);
    const inside = pixel(screen, photo.box[0] + 18 * density, photo.box[1] + 18 * density);
    check(
      !is(corner, [255, 128, 0], 120) && is(inside, [255, 128, 0]),
      `the photo takes the bubble's corner (corner ${corner.join(',')}, 18 dp in ${inside.join(',')})`,
    );
  }
  const inset = all.find((n) => n.text === 'inset');
  const portrait = all.find(
    (n) => n.text === 'Photo' && inset && n.box[1] >= inset.box[1] && n.box[3] <= inset.box[3],
  );
  check(Boolean(inset && portrait), 'the inset bubble and its photo are there');
  if (inset && portrait) {
    const s = size(portrait);
    check(
      near(s.w, 160) && near(s.h, 320),
      `a 1:2 photo is fitted into 260 x 320 (${s.w.toFixed(1)} x ${s.h.toFixed(1)})`,
    );
    check(
      near(dp(portrait.box[0] - inset.box[0]), 12) && near(dp(portrait.box[1] - inset.box[1]), 8),
      "the inset photo keeps the bubble's padding (12 and 8 dp)",
    );
    // Concentric: the photo's corner radius is the bubble's 18 less the 8 of the nearest edge, so 10 dp: the corner pixel is the bubble's, 10 dp in the photo's.
    const corner = pixel(screen, portrait.box[0] + 1, portrait.box[1] + 1);
    const inside = pixel(screen, portrait.box[0] + 10 * density, portrait.box[1] + 10 * density);
    check(
      !is(corner, [0, 90, 255], 120) && is(inside, [0, 90, 255]),
      `the inset photo's corner is concentric (corner ${corner.join(',')}, 10 dp in ${inside.join(',')})`,
    );
  }
}

// The albums, down the page.
for (let i = 0; i < 3; i++) {
  adb('shell', 'input', 'swipe', '540', '1900', '540', '500', '500');
  await sleep(400);
}
await sleep(800);
screen = shot();
all = nodes();
{
  const album3 = all.find((n) => /^Album of 3/.test(n.text));
  const album12 = all.find((n) => /^Album of 12/.test(n.text));
  check(Boolean(album3 && album12), 'both albums are there');
  if (album3) {
    const cells = [1, 2, 3].map((i) => all.find((n) => n.text === `Photo ${i} of 3`));
    check(cells.every(Boolean), 'the three cells are there');
    if (cells.every(Boolean)) {
      const [a, b, c] = cells.map(size);
      const frame = size(album3);
      check(
        near(frame.w, 260) && near(frame.h, 195),
        `the album of three is 260 x 195 (${frame.w.toFixed(1)} x ${frame.h.toFixed(1)})`,
      );
      check(
        near(a.w, 260) && near(a.h, 97, 1.6),
        `rows [1, 2]: the first cell is the banner, 260 wide (${a.w.toFixed(1)} x ${a.h.toFixed(1)})`,
      );
      check(
        near(b.w, 129) && near(c.w, 129),
        `the two under it are 129 wide (${b.w.toFixed(1)}, ${c.w.toFixed(1)})`,
      );
      check(
        near(dp(cells[2].box[0] - cells[1].box[2]), 2),
        `the cells are a seam of 2 dp apart (${dp(cells[2].box[0] - cells[1].box[2]).toFixed(1)})`,
      );
      check(
        is(
          pixel(
            screen,
            (cells[0].box[0] + cells[0].box[2]) / 2,
            (cells[0].box[1] + cells[0].box[3]) / 2,
          ),
          [255, 128, 0],
        ),
        'the first cell is the file photo',
      );
      const tile = pixel(
        screen,
        (cells[1].box[0] + cells[1].box[2]) / 2,
        (cells[1].box[1] + cells[1].box[3]) / 2,
      );
      check(
        !is(tile, [60, 60, 60], 30) && !is(tile, [255, 128, 0], 60),
        `the second cell is the packed image, loaded (${tile.join(',')})`,
      );
      check(
        is(
          pixel(
            screen,
            (cells[2].box[0] + cells[2].box[2]) / 2,
            (cells[2].box[1] + cells[2].box[3]) / 2,
          ),
          [230, 0, 200],
        ),
        'the third cell is the square file photo',
      );
    }
  }
  if (album12) {
    const frame = size(album12);
    check(
      near(frame.w, 260) && near(frame.h, 244),
      `ten cells in three rows: 260 x 244 (${frame.w.toFixed(1)} x ${frame.h.toFixed(1)})`,
    );
    const shown = all.filter((n) => /^Photo \d+ of 12$/.test(n.text));
    check(shown.length === 10, `ten of the twelve photos are cells (${shown.length})`);
    check(
      all.some((n) => n.text === '+2'),
      'the last cell says "+2"',
    );
  }
  const bare = all.find((n) => n.text === 'bare');
  const photo = all.find(
    (n) => n.text === 'Photo' && bare && n.box[1] >= bare.box[1] && n.box[3] <= bare.box[3],
  );
  if (bare && photo) {
    const s = size(photo);
    check(
      near(s.w, 260) && near(s.h, 260),
      `a 1:1 photo is 260 x 260 (${s.w.toFixed(1)} x ${s.h.toFixed(1)})`,
    );
    check(
      near(dp(bare.box[3] - bare.box[1]), s.h),
      'with no bubble the message is the photo alone (no padding above or under it)',
    );
    const beside = pixel(screen, photo.box[0] - 4, (photo.box[1] + photo.box[3]) / 2);
    check(!is(beside, [230, 0, 200], 120), 'nothing is drawn around it (no bubble fill)');
  } else check(false, 'the bare photo is there');
}
console.log(`captures in ${dir}`);
if (!failures.length && !process.argv.includes('--keep'))
  rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
