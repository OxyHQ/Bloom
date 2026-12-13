// node stories-turn.mjs <dist> <prefix> : BloomSocial's stories viewer (examples/Stories' sample people) turns from one person to the next the
// same way whatever moves it: a tap past a person's last story, the end of their last story, a tap back from their first, a swipe and the arrow
// key all turn the cube (the pager scrolled over frames, never set at once), onto the very page that was drawn beside it (never built again,
// blank, as it turns), and the end of the last person's last story closes the viewer. The end of a story moving it at once, with no turn, was the bug.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
// BLOOM_CHECK_REQUIRE: a package.json beside a `playwright-core` (the CI job installs one); BLOOM_CHECK_CHROME: a browser executable (none: Playwright's own).
const require = createRequire(
  process.env.BLOOM_CHECK_REQUIRE ?? '/Users/nate/Developer/OxyHQ/Gemies/package.json',
);
const { chromium } = require('playwright-core');
const exe =
  process.env.BLOOM_CHECK_CHROME ??
  globSync(
    '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
  )[0];
const [dist, prefix] = process.argv.slice(2);
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};
const server = http
  .createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(dist, p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
    res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
    res.end(fs.readFileSync(f));
  })
  .listen(0);
const port = server.address().port;
const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`);
  if (!ok) bad++;
};

// A phone: the cube.
const context = await b.newContext({
  viewport: { width: 412, height: 892 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
});
const p = await context.newPage();
const logs = [];
p.on('pageerror', (e) => logs.push(e.message));
await p.goto(`http://localhost:${port}/`);

/** Starts watching a turn: the page in front, the pager's scroll each frame, and the node each page draws now. */
const watch = () =>
  p.evaluate(() => {
    const pager = document.querySelector('.bl-pager');
    const width = pager.clientWidth;
    const slots = [...pager.querySelectorAll(':scope > .bl-pager-page')];
    const started = performance.now();
    const turn = {
      from: Math.round(pager.scrollLeft / width),
      width,
      lefts: [],
      drawn: slots.map((s) => s.firstElementChild),
      slots,
    };
    window.__turn = turn;
    const frame = () => {
      turn.lefts.push(pager.scrollLeft);
      if (performance.now() - started < 9000) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
/** The turn watched: where it went, how many frames it spent between the two pages, and whether both pages are the nodes drawn before it. */
const turned = () =>
  p.evaluate(() => {
    const turn = window.__turn;
    const pager = document.querySelector('.bl-pager');
    if (!pager) return { closed: true };
    const to = Math.round(pager.scrollLeft / turn.width);
    const low = Math.min(turn.from, to) * turn.width;
    const high = Math.max(turn.from, to) * turn.width;
    return {
      from: turn.from,
      to,
      frames: turn.lefts.filter((left) => left > low + 2 && left < high - 2).length,
      kept:
        turn.slots[to]?.firstElementChild === turn.drawn[to] &&
        turn.slots[turn.from]?.firstElementChild === turn.drawn[turn.from],
    };
  });
const judge = async (name, step) => {
  const t = await turned();
  check(`${name}: the next person comes`, t.to === t.from + step, JSON.stringify(t));
  check(`${name}: the cube turns over frames, never at once`, t.frames >= 3, JSON.stringify(t));
  check(
    `${name}: the page turned to is the one drawn beside it`,
    t.kept === true,
    JSON.stringify(t),
  );
};
const tap = (x, y) => p.touchscreen.tap(x, y);
const key = (k) => p.keyboard.press(k);

// The people: You, Lena, Kai (two stories), Mo (one), Inés, Theo (two), Ana (one), each a page of the pager.
await p.locator(`[aria-label="Kai's story, not seen"]`).click();
await p.waitForSelector('.bl-pager');
await p.waitForTimeout(1200);
// Kai's second story (a tap on the card's trailing side, below its mention), then a tap past it: Kai to Mo.
await tap(300, 600);
await p.waitForTimeout(600);
await watch();
await tap(300, 600);
await p.waitForTimeout(1500);
await judge('a tap past the last story', 1);
// Mo's only story ends: Mo to Inés.
await watch();
await p.waitForTimeout(6500);
await judge("the end of a person's last story", 1);
// A tap back from Inés's first story: to Mo's (his page already showing it).
await watch();
await tap(40, 300);
await p.waitForTimeout(1500);
await judge("a tap back from a person's first story", -1);
// A swipe: Mo to Inés. Headless Chromium turns no synthetic touch gesture into a scroll; the pager's own scroll, as a trackpad's
// sideways wheel moves it, is the same snap and the same settle.
await watch();
await p.mouse.move(300, 400);
await p.mouse.wheel(260, 0);
await p.waitForTimeout(1500);
await judge('a swipe', 1);
// The arrow key through Inés's stories, then past her last: Inés to Theo.
await p.evaluate(() => document.activeElement?.blur?.());
for (let step = 0; step < 3; step++) {
  await key('ArrowRight');
  await p.waitForTimeout(400);
}
await watch();
await key('ArrowRight');
await p.waitForTimeout(1500);
await judge('the arrow key past the last story', 1);
// Theo, then Ana's only story, then past the last person: the viewer closes.
await key('ArrowRight');
await p.waitForTimeout(400);
await key('ArrowRight');
await p.waitForTimeout(1500);
await key('ArrowRight');
await p.waitForTimeout(1500);
check('past the last person the viewer closes', (await p.locator('.bl-pager').count()) === 0);
check('no page errors', logs.length === 0, logs.join(' | '));
await p.screenshot({ path: `${prefix}-stories-turn.png` });
await b.close();
server.close();
process.exit(bad ? 1 : 0);
