#!/usr/bin/env node
// The welcome deck (`SuggestionStack`) on a real emulator: its opening is magnetic. Whatever way a gesture ends (a slow drag released short
// or far, a flick either way, a drag back after the deck has opened, a finger held half way and let go, a touch that interrupts the glide, a
// press on the cover), the deck rests folded (scroll 0) or open (scroll at `stop`), never between, and the release runs ONE animation: the
// frames after it move one way only, and the page's own settle (the safety net for a gesture that ended without a fling) never has to run.
// The runtime logs every frame's scroll and progress and every release's decision under the tag BloomDeck when it is set to VERBOSE
// (`setprop log.tag.BloomDeck VERBOSE`); this reads those lines. Builds `tests/suggestion-deck`.
//
//   ANDROID_SERIAL=emulator-5584 BLOOM=path/to/bloom GRADLE=path/to/gradle ADB=path/to/adb node crates/native/scripts/suggestion-deck-device.mjs
//
// Not part of `cargo test`: it needs the Android SDK, Gradle and a device. An emulator draws in software, so this checks the logic and counts
// frames; it cannot measure 60 or 120 frames a second (that needs a phone).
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
const adb = (...argv) =>
  execFileSync(adbPath, ['-s', serial, ...argv], { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const PACKAGE = 'so.bloom.deck';

const dir = mkdtempSync(join(tmpdir(), 'suggestion-deck-'));
cpSync(join(here, '../tests/suggestion-deck'), dir, { recursive: true });
const run = (cmd, argv, cwd) => {
  const r = spawnSync(cmd, argv, { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} failed`);
};
// APK=path installs an app built earlier (the deck's Kotlin edited in the generated project) instead of building one from the compiler.
if (!process.env.APK) {
  run(process.env.BLOOM ?? 'bloom', ['build', 'android', '--target', 'native', '--generate'], dir);
  run(
    process.env.GRADLE ?? 'gradle',
    ['--offline', ':app:assembleDebug', '--console=plain', '-q'],
    join(dir, '.bloom/native/android'),
  );
}
adb(
  'install',
  '-r',
  process.env.APK ?? join(dir, '.bloom/native/android/app/build/outputs/apk/debug/app-debug.apk'),
);
adb('shell', 'setprop', 'log.tag.BloomDeck', 'VERBOSE');

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

// ---- the probe's lines ---------------------------------------------------------------------------------------------------------------------

function lines() {
  const out = [];
  for (const raw of adb('logcat', '-d', '-v', 'epoch', '-s', 'BloomDeck:V').split('\n')) {
    const time = Number(raw.match(/^\s*(\d+\.\d+)/)?.[1]);
    const frame = raw.match(/frame at=(\S+) t=(\S+)/);
    const fling = raw.match(/fling (free|snap) v=(\S+) at=(\S+)(?: landing=(\S+) to=(\S+))?/);
    const settle = raw.match(/settle at=(\S+)/);
    const motion = raw.match(/motion stop=(\S+) unfold=(\S+)/);
    if (frame) out.push({ kind: 'frame', time, at: Number(frame[1]), t: Number(frame[2]) });
    else if (fling)
      out.push({
        kind: `fling-${fling[1]}`,
        time,
        v: Number(fling[2]),
        at: Number(fling[3]),
        to: Number(fling[5]),
      });
    else if (settle) out.push({ kind: 'settle', time, at: Number(settle[1]) });
    else if (motion)
      out.push({ kind: 'motion', time, stop: Number(motion[1]), unfold: Number(motion[2]) });
  }
  return out;
}

/** Waits until the probe has been quiet for two polls. */
async function quiet() {
  let last = -1;
  for (let i = 0; i < 40; i++) {
    await sleep(450);
    const n = lines().length;
    if (n === last) return;
    last = n;
  }
}

function launch() {
  adb('shell', 'am', 'force-stop', PACKAGE);
  adb('logcat', '-c');
  adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`);
}

const X = 540;
const swipe = (fromY, toY, ms) =>
  adb('shell', 'input', 'swipe', String(X), String(fromY), String(X), String(toY), String(ms));
const motionEvent = (action, y) =>
  adb('shell', 'input', 'motionevent', action, String(X), String(y));

/** The deck is open when no cover is left in the accessibility tree (a covered card has its cover and nothing else named). */
function coverShown() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/deck.xml');
  return adb('shell', 'cat', '/sdcard/deck.xml').includes('The TypeScript 7 migration passed CI. ');
}

launch();
await sleep(5000);
// A first drag warms the app up (the first frames of a launch hitch); it must end on an end too.
swipe(1900, 1300, 400);
await quiet();
swipe(1300, 1900, 400);
await quiet();
let { stop, unfold } = lines().findLast((l) => l.kind === 'motion') ?? {};
check(
  Number.isFinite(stop) && stop > 50,
  `the deck reports its opening: stop ${stop} dp, unfold ${unfold} dp`,
);

/** The state the page is in now: its last frame (scroll in dp and the unfold progress). */
const here_ = () => lines().findLast((l) => l.kind === 'frame') ?? { at: 0, t: 0 };
const folded = (s) => s.at < 0.75 && s.t === 0;
const open = (s) => s.at >= stop - 0.75;

/**
 * Runs one gesture and checks how it ended: on an end (folded or open), the release ran at most one animation (a touch that interrupts
 * the glide may start another, and only the last one is held to this), and the frames after the release moved one way only.
 */
async function gesture(name, act, want, options = {}) {
  adb('logcat', '-c');
  await act();
  await quiet();
  return judge(name, lines(), want, options);
}

function judge(name, log, want, { interrupted = false } = {}) {
  const end = log.findLast((l) => l.kind === 'frame') ?? { at: 0, t: 0 };
  const state = folded(end) ? 'folded' : open(end) ? 'open' : 'BETWEEN';
  const animations = log.filter((l) => l.kind === 'fling-snap' || l.kind === 'settle');
  const release = log.findLastIndex((l) => l.kind === 'fling-snap');
  const last =
    release < 0
      ? []
      : log.slice(release).filter((l) => l.kind === 'fling-snap' || l.kind === 'settle');
  const after = release < 0 ? [] : log.slice(release).filter((l) => l.kind === 'frame');
  const direction = Math.sign((log[release]?.to ?? end.at) - (log[release]?.at ?? end.at));
  let reversals = 0;
  for (let i = 1; i < after.length; i++)
    if ((after[i].at - after[i - 1].at) * direction < -0.75) reversals++;
  const ms = after.length ? Math.round((after.at(-1).time - log[release].time) * 1000) : 0;
  console.log(
    `     ${name}: ends ${state} (scroll ${end.at.toFixed(1)} dp, progress ${end.t.toFixed(2)}); ${animations.map((a) => a.kind).join(', ') || 'no animation'}; ${after.length} frames in ${ms} ms after the release`,
  );
  check(state !== 'BETWEEN', `${name}: rests on an end, not between`);
  if (want) check(state === want, `${name}: ends ${want}`);
  check(
    !log.some((l) => l.kind === 'settle'),
    `${name}: the release left nothing for the page's own settle to finish`,
  );
  check(
    interrupted ? last.length <= 1 : animations.length <= 1,
    `${name}: one animation after the release (${animations.length} in all, ${last.length} after the last release)`,
  );
  check(
    reversals === 0,
    `${name}: the frames after the release go one way (${reversals} reversals)`,
  );
  check(
    coverShown() === (state === 'folded'),
    `${name}: the cover is in the accessibility tree exactly while the deck is folded`,
  );
  return { end, log, state };
}

/** The deck folded (a hard flick down) or open at its stop (a press on the cover), as the start of a gesture. */
async function startFrom(state) {
  if (!folded(here_())) {
    swipe(500, 2000, 90);
    await quiet();
  }
  if (!folded(here_())) {
    swipe(500, 2000, 90);
    await quiet();
  }
  if (state === 'open') {
    adb('shell', 'input', 'tap', String(X), '1240');
    await quiet();
  }
  check(
    state === 'open' ? open(here_()) : folded(here_()),
    `the next gesture starts ${state} (scroll ${here_().at.toFixed(1)} dp)`,
  );
}

// Slow drags: the end nearer to where the finger lets go, whatever the length of the drag.
await startFrom('folded');
await gesture('slow drag released short (95 dp)', () => swipe(1900, 1650, 1600), 'folded');
await gesture('slow drag released past the middle (230 dp)', () => swipe(1900, 1300, 1600), 'open');

// Flicks decide the end whatever the position: a short fast one opens, a short fast one back folds. An emulator that hitches can hand the
// runtime a release with no velocity (the log says so: `fling snap v=0`), which is a slow release and goes by position; a flick is tried
// again until the release had a velocity, and held to the end it points to.
async function flick(name, from, to, want) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    await startFrom(from);
    adb('logcat', '-c');
    swipe(...(from === 'folded' ? [1900, 1650] : [1500, 1750]), 70);
    await quiet();
    const log = lines();
    const release = log.find((l) => l.kind === 'fling-snap');
    if (release && Math.abs(release.v) > 300) {
      judge(name, log, want);
      return;
    }
    console.log(
      `     ${name}: attempt ${attempt} released at ${release?.v?.toFixed(0)} dp/s (the emulator hitched), trying again`,
    );
  }
  check(false, `${name}: a release with a velocity in four attempts`);
}
await flick('flick up', 'folded', 'open', 'open');
await flick('flick down', 'open', 'folded', 'folded');

// Open, then back: the case that used to rest half way (the touch on the open deck switched the snap off).
for (const [back, want] of [
  [400, 'open'],
  [560, 'folded'],
  [700, 'folded'],
]) {
  await startFrom('open');
  await gesture(
    `back ${back} px from the open deck, released slowly`,
    () => swipe(900, 900 + back, 1400),
    want,
  );
}
await startFrom('folded');
await gesture('open with a long drag (800 px)', () => swipe(1900, 1100, 900), 'open');
await gesture('back 1500 px, released slowly', () => swipe(600, 2100, 1600), 'folded');

// A finger held half way (the way the stall was reproduced), then let go: from folded and from open.
for (const [hold, want] of [
  [250, 'folded'],
  [380, 'folded'],
  [460, 'open'],
  [560, 'open'],
]) {
  await startFrom('folded');
  await gesture(
    `finger held at ${hold} px, then let go`,
    async () => {
      motionEvent('DOWN', 1900);
      for (let dy = 20; dy <= hold; dy += 20) motionEvent('MOVE', 1900 - dy);
      await sleep(900);
      motionEvent('UP', 1900 - hold);
    },
    want,
  );
}
for (const [hold, want] of [
  [300, 'open'],
  [500, 'folded'],
]) {
  await startFrom('open');
  await gesture(
    `finger held ${hold} px back from the open deck, then let go`,
    async () => {
      motionEvent('DOWN', 900);
      for (let dy = 20; dy <= hold; dy += 20) motionEvent('MOVE', 900 + dy);
      await sleep(900);
      motionEvent('UP', 900 + hold);
    },
    want,
  );
}

// A touch that interrupts the glide of a flick: the page is caught where it is and, let go again, rests on an end.
await startFrom('folded');
await gesture(
  'a touch interrupts the glide',
  async () => {
    swipe(1900, 1650, 70);
    await sleep(90);
    adb('shell', 'input', 'tap', String(X), '1200');
  },
  undefined,
  { interrupted: true },
);

// A press on the cover opens it.
await startFrom('folded');
await gesture('press on the cover', () => adb('shell', 'input', 'tap', String(X), '1240'), 'open');

// Inside the open deck the page's own fling runs (nothing to snap): it ends open.
await startFrom('open');
{
  adb('logcat', '-c');
  swipe(1900, 1000, 120);
  await quiet();
  const log = lines();
  const end = log.findLast((l) => l.kind === 'frame') ?? { at: 0, t: 0 };
  check(open(end), `a fling inside the open deck scrolls on (scroll ${end.at.toFixed(1)} dp)`);
  check(
    !log.some((l) => l.kind === 'fling-snap' || l.kind === 'settle'),
    'a fling inside the open deck is not snapped',
  );
}

// A fling from the open deck that carries into the opening ends on an end (it lands between and is caught by the magnet).
await gesture('a long fast fling back from the open deck', () => swipe(900, 2000, 120));

// The top card keeps its text while it is visible: with a finger held at points of the opening, the rows of its cover-high band (cover
// text, detail title, or both cross-fading) hold ink at every point, never a card with its text gone half way. The ink is the count of
// pixels darker than the card's fill in the band under the card's top edge (found at the card's left, where the fill is near white), as a
// share of what the folded cover has.
const ink = (shot) => {
  const at = (x, y) => shot.data.slice((y * shot.width + x) * 4, (y * shot.width + x) * 4 + 3);
  let top = -1;
  for (let y = 380; y < 2150 && top < 0; y++) {
    const [r, g] = at(70, y);
    if (r >= 254 && g >= 247) top = y;
  }
  if (top < 0) return { top, count: 0 };
  let count = 0;
  for (let y = top + 8; y < top + 8 + 180; y++) {
    for (let x = 90; x < 1000; x++) {
      const [r, g, b] = at(x, y);
      if (0.3 * r + 0.59 * g + 0.11 * b < 215) count++;
    }
  }
  return { top, count };
};
const series = [];
for (const hold of [0, 50, 90, 130, 170, 210, 250, 290, 330, 380]) {
  await startFrom('folded');
  motionEvent('DOWN', 1900);
  for (let dy = 20; dy <= hold; dy += 20) motionEvent('MOVE', 1900 - dy);
  if (hold) motionEvent('MOVE', 1900 - hold);
  await sleep(900);
  const t = here_().t;
  const shot = decode(
    execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }),
  );
  series.push({ hold, t, ...ink(shot) });
  motionEvent('UP', 1900 - hold);
  await quiet();
}
const rest = series[0].count;
console.log(
  `     title ink by progress (share of the folded cover's): ${series.map((p) => `${p.t.toFixed(2)}:${Math.round((100 * p.count) / rest)}%`).join(' ')}`,
);
const least = Math.min(...series.map((p) => p.count / rest));
check(
  series.every((p) => p.top > 0),
  'the top card is found at every point',
);
check(
  least > 0.6,
  `the top card keeps its text at every point of the opening (least ${Math.round(100 * least)} % of the folded cover's ink)`,
);

check(
  !adb('logcat', '-d', '-s', 'AndroidRuntime:E').includes('FATAL EXCEPTION'),
  'the app did not stop',
);
rmSync(dir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
