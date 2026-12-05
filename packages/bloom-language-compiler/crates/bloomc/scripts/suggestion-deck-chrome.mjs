#!/usr/bin/env node
// The welcome deck (`SuggestionStack`) on the DOM build, in a real browser: folded it draws the stack (the first card and, behind it,
// the rounded edges of the next two), a card's cover and its detail cross-fade so the card keeps its text all the way, and its opening is
// magnetic: the page rests at the top or at the stop and never between (CSS scroll snap, so the browser's own fling picks the end), while
// past the stop the cards scroll freely. Builds `crates/native/tests/suggestion-deck` for the DOM, serves it and drives it with
// playwright-core and CDP touch gestures (a slow drag, a flick, a drag back after opening).
//
//   BLOOM=path/to/bloom CHROME_PATH=path/to/chrome PLAYWRIGHT_CORE=path/to/playwright-core \
//     node crates/bloomc/scripts/suggestion-deck-chrome.mjs
//
// Not part of `cargo test`: it needs Chrome.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { cpSync, createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const chrome =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const bloom = process.env.BLOOM ?? 'bloom';
const playwright = [
  process.env.PLAYWRIGHT_CORE,
  join(homedir(), 'Developer/OxyHQ/Gemies/node_modules/playwright-core'),
]
  .filter(Boolean)
  .map((path) => {
    try {
      return createRequire(import.meta.url)(path);
    } catch {}
  })
  .find(Boolean);
if (!playwright)
  throw new Error('playwright-core not found (set PLAYWRIGHT_CORE to its directory)');
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const root = mkdtempSync(join(tmpdir(), 'suggestion-deck-web-'));
cpSync(join(here, '../../native/tests/suggestion-deck'), root, { recursive: true });
const build = spawnSync(bloom, ['build', 'web', '--renderer', 'dom'], {
  cwd: root,
  stdio: 'inherit',
});
if (build.status !== 0) throw new Error('bloom build web failed');
const dist = join(root, '.bloom/dist/web');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
};
const server = await new Promise((done) => {
  const s = createServer((request, response) => {
    // Only files under the build: a request path is resolved and must stay inside `dist`.
    const root = resolve(dist);
    const path = resolve(
      root,
      `.${request.url === '/' ? '/index.html' : request.url.split('?')[0]}`,
    );
    if (!path.startsWith(root + sep) || !existsSync(path) || !statSync(path).isFile())
      return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    createReadStream(path).pipe(response);
  });
  s.listen(0, () => done(s));
});
const url = `http://localhost:${server.address().port}/`;
const browser = await playwright.chromium.launch({
  executablePath: chrome,
  args: ['--no-sandbox'],
});
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForTimeout(1200);

  const deck = '.bl-suggestion-deck';
  const scrollTop = () => page.evaluate((s) => document.querySelector(s).scrollTop, deck);
  const set = (y) =>
    page.evaluate(
      ([s, y]) => {
        const d = document.querySelector(s);
        d.style.scrollSnapType = 'none';
        d.scrollTop = y;
        d.style.scrollSnapType = '';
      },
      [deck, y],
    );
  check((await page.locator('.bl-suggestion-item').count()) === 5, 'the deck draws its five cards');

  // The folded stack: the first card and, behind it, the edges of the next two (the cards are clipped to their cover, scaled in and moved
  // up under the first); each draws its own rim inside that window, so the three edges are distinct.
  const stack = await page.evaluate((s) => {
    const items = [...document.querySelectorAll(`${s} .bl-suggestion-item`)];
    return items.map((item) => {
      const card = item.querySelector('.bl-suggestion-card');
      const box = card.getBoundingClientRect();
      const rim = getComputedStyle(card, '::after');
      return {
        top: Math.round(box.top),
        bottom: Math.round(box.bottom),
        rim: rim.content !== 'none' && rim.boxShadow !== 'none',
        rimHeight: rim.height,
        visible: getComputedStyle(item).visibility,
      };
    });
  }, deck);
  console.log(
    `     folded: ${stack
      .slice(0, 4)
      .map((c) => `[${c.top}..${c.bottom} rim ${c.rimHeight}]`)
      .join(' ')}`,
  );
  check(
    stack.slice(0, 3).every((c) => c.rim),
    'each of the first three cards draws its own rim',
  );
  check(
    stack.slice(0, 3).every((c) => c.rimHeight === '72px'),
    "folded, the rim is the cover's height",
  );
  check(
    new Set(stack.slice(0, 3).map((c) => c.top)).size === 3,
    `the three cards sit at different heights, so their edges show (${stack
      .slice(0, 3)
      .map((c) => c.top)
      .join(', ')})`,
  );

  // A card's text: the cover and the detail cross-fade over one stretch, so their opacities add up to one.
  const opacities = [];
  // The magnet would take the page off these in-between points, so it is off while they are read.
  await page.evaluate((s) => (document.querySelector(s).style.scrollSnapType = 'none'), deck);
  for (const y of [0, 20, 40, 60, 80, 100, 140, 200]) {
    await page.evaluate(([s, y]) => (document.querySelector(s).scrollTop = y), [deck, y]);
    await page.waitForTimeout(120);
    opacities.push(
      await page.evaluate((s) => {
        const item = document.querySelector(`${s} .bl-suggestion-item`);
        const summary = Number(
          getComputedStyle(item.querySelector('.bl-suggestion-summary')).opacity,
        );
        const detail = Number(
          getComputedStyle(item.querySelector('.bl-suggestion-detail')).opacity,
        );
        return { summary, detail };
      }, deck),
    );
  }
  console.log(
    `     cover/detail at 0 20 40 60 80 100 140 200 px: ${opacities.map((o) => `${o.summary.toFixed(2)}/${o.detail.toFixed(2)}`).join(' ')}`,
  );
  check(
    opacities.every((o) => Math.abs(o.summary + o.detail - 1) < 0.02),
    'a card keeps its text: its cover and detail opacities add up to one at every point of the opening',
  );
  await page.evaluate((s) => (document.querySelector(s).style.scrollSnapType = ''), deck);
  await set(0);

  // The magnet.
  const stop = await page.evaluate((s) => {
    const d = document.querySelector(s);
    d.querySelector('.bl-suggestion-stop').scrollIntoView({ block: 'start', behavior: 'instant' });
    return d.scrollTop;
  }, deck);
  const max = await page.evaluate((s) => {
    const d = document.querySelector(s);
    return d.scrollHeight - d.clientHeight;
  }, deck);
  check(stop > 100 && max > stop + 100, `the opening is ${stop} px and the deck scrolls ${max} px`);
  await set(0);
  async function gesture(name, from, dy, speed, want) {
    await set(from);
    await page.waitForTimeout(200);
    await cdp.send('Input.synthesizeScrollGesture', {
      x: 195,
      y: 500,
      yDistance: -dy,
      speed,
      gestureSourceType: 'touch',
      preventFling: false,
    });
    await page.waitForTimeout(1500);
    const y = await scrollTop();
    const state = Math.abs(y) < 1 ? 'folded' : y >= stop - 1 ? 'open' : 'BETWEEN';
    console.log(
      `     ${name}: from ${from} by ${dy} at ${speed} px/s -> ${y.toFixed(1)} (${state})`,
    );
    check(state !== 'BETWEEN', `${name}: rests on an end, not between`);
    if (want) check(state === want, `${name}: ends ${want}`);
  }
  await gesture('slow drag released short', 0, 90, 25, 'folded');
  await gesture('slow drag released past the middle', 0, 250, 25, 'open');
  await gesture('drag with some speed', 0, 90, 150);
  await gesture('flick up', 0, 100, 2500, 'open');
  await gesture('flick down from the open deck', stop, -100, 2500, 'folded');
  await gesture('back 120 px from the open deck, slowly', stop, -120, 25, 'open');
  await gesture('back 220 px from the open deck, slowly', stop, -220, 25, 'folded');
  await gesture('back 120 px from the open deck, with some speed', stop, -120, 150);
  await gesture('a long fling back from the open deck', max, -900, 2500);
  // The wheel and the trackpad: notches (or a stream of small deltas) and a pause; the page rests on an end once the wheel stops.
  async function wheel(name, from, deltas, gap, want) {
    await set(from);
    await page.waitForTimeout(250);
    await page.mouse.move(195, 500);
    for (const d of deltas) {
      await page.mouse.wheel(0, d);
      await page.waitForTimeout(gap);
    }
    await page.waitForTimeout(1500);
    const y = await scrollTop();
    const state = Math.abs(y) < 1 ? 'folded' : y >= stop - 1 ? 'open' : 'BETWEEN';
    console.log(
      `     ${name}: from ${from}, ${deltas.length} deltas of ${deltas[0]} px every ${gap} ms -> ${y.toFixed(1)} (${state})`,
    );
    check(state !== 'BETWEEN', `${name}: rests on an end, not between`);
    if (want) check(state === want, `${name}: ends ${want}`);
  }
  // A turn of the wheel takes the opening to the end it points to in one smooth scroll (the direction decides, as a flick does on the native
  // apps: a single notch is enough); the turns that follow it are held until it lands, then the cards scroll freely. Playwright's wheel sends
  // discrete events, so a stream of small deltas stands for a trackpad's.
  await wheel('one notch forward', 0, [100], 0, 'open');
  await wheel('a small turn forward', 0, [8], 0, 'open');
  await wheel('three quick notches', 0, [100, 100, 100], 60, 'open');
  await wheel('a trackpad-like stream forward', 0, Array(8).fill(10), 16, 'open');
  await wheel('one notch back from the open deck', stop, [-100], 0, 'folded');
  await wheel('a trackpad-like stream back', stop, Array(30).fill(-14), 16, 'folded');
  await wheel('a turn back from inside the opening', 150, [-40], 0, 'folded');
  await wheel('a turn back at the top', 0, [-100], 0, 'folded');
  await wheel('wheel inside the open deck', stop + 100, Array(10).fill(60), 30, 'open');
  await set(stop + 200);
  await page.waitForTimeout(200);
  await cdp.send('Input.synthesizeScrollGesture', {
    x: 195,
    y: 500,
    yDistance: -300,
    speed: 400,
    gestureSourceType: 'touch',
    preventFling: false,
  });
  await page.waitForTimeout(1500);
  const free = await scrollTop();
  check(free > stop + 300, `past the stop the cards scroll freely (${free.toFixed(0)} px)`);
  check(errors.length === 0, `the page raised no error ${errors.join('; ')}`);
} finally {
  await browser.close();
  server.close();
}
if (!failures.length) rmSync(root, { recursive: true, force: true });
else console.log(`kept ${root}`);
process.exit(failures.length ? 1 : 0);
