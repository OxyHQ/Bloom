// node controls.mjs <dist> <prefix> : BloomUI's RangeSlider and ChoiceList in a real browser. The range's region is 32 tall, its two 20
// thumbs stand at their values' places on its middle; a drag moves the nearer thumb, snapped, never past the other, and letting go
// commits; an arrow key moves a focused thumb a step and the thumb names its value. The choice list is one stop (the chosen option),
// a press chooses, an arrow moves the focus without choosing and Return chooses.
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
const [dist] = process.argv.slice(2);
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
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : `  ${d}`}`);
  if (!ok) bad++;
};
const near = (a, b, by = 1) => Math.abs(a - b) <= by;

const p = await (await b.newContext({ viewport: { width: 600, height: 800 } })).newPage();
const logs = [];
p.on('pageerror', (e) => logs.push(e.message));
await p.goto(`http://localhost:${port}/`);
await p.waitForTimeout(1500);

const text = (id) =>
  p.evaluate((id) => document.querySelector(`[data-testid="${id}"]`)?.textContent, id);
const thumbs = () =>
  p.evaluate(() =>
    [...document.querySelectorAll('[aria-label^="Minimum"], [aria-label^="Maximum"]')].map((n) => {
      const r = n.getBoundingClientRect();
      return {
        label: n.getAttribute('aria-label'),
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        w: r.width,
      };
    }),
  );
const region = await p.evaluate(() => {
  const n = document.querySelector('[aria-label="Price range"]');
  if (!n) return null;
  const r = n.getBoundingClientRect();
  return { x: r.left, w: r.width, h: r.height, y: r.top };
});
check("the range's region is 32 tall", region && near(region.h, 32), JSON.stringify(region));
let t = await thumbs();
check('two thumbs, 20 wide', t.length === 2 && t.every((x) => near(x.w, 20)), JSON.stringify(t));
if (region && t.length === 2) {
  check(
    "the lower thumb stands at its value's place",
    near(t[0].cx, region.x + region.w * 0.25, 1.5),
    `${t[0].cx}`,
  );
  check(
    "the upper thumb stands at its value's place",
    near(t[1].cx, region.x + region.w * 0.75, 1.5),
    `${t[1].cx}`,
  );
  check("the thumbs stand at the region's middle", near(t[0].cy, region.y + 16, 1.5), `${t[0].cy}`);
  await p.mouse.move(t[0].cx, t[0].cy);
  await p.mouse.down();
  await p.mouse.move(region.x + region.w * 0.5, t[0].cy, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  check(
    'dragging the lower thumb moves it, snapped',
    (await text('price')) === '2000-3000',
    await text('price'),
  );
  check(
    'letting go commits the range',
    (await text('committed')) === '2000-3000',
    await text('committed'),
  );
  t = await thumbs();
  await p.mouse.move(t[0].cx, t[0].cy);
  await p.mouse.down();
  await p.mouse.move(region.x + region.w * 0.95, t[0].cy, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  check(
    'the lower thumb never passes the upper',
    (await text('price')) === '3000-3000',
    await text('price'),
  );
}
await p.focus('[aria-label^="Maximum"]');
await p.keyboard.press('ArrowRight');
await p.waitForTimeout(200);
check(
  'an arrow key moves a focused thumb a step',
  (await text('price')) === '3000-3050',
  await text('price'),
);
const named = await p.evaluate(() => [
  document.activeElement?.getAttribute('aria-label'),
  document.querySelector('[aria-label^="Maximum"]')?.getAttribute('aria-label'),
]);
check(
  'a thumb names its value and keeps the focus',
  named[0] === 'Maximum, 3050' && named[1] === 'Maximum, 3050',
  JSON.stringify(named),
);

await p.click('[role="option"][aria-label="Red"]');
await p.waitForTimeout(200);
check('a press chooses an option', (await text('color')) === '#ef4444', await text('color'));
const stops = await p.evaluate(() =>
  [...document.querySelectorAll('[role="listbox"] [role="option"]')]
    .filter((n) => n.tabIndex >= 0)
    .map((n) => n.getAttribute('aria-label')),
);
check(
  'the list is one stop, the chosen option',
  JSON.stringify(stops) === '["Red"]',
  JSON.stringify(stops),
);
await p.focus('[role="option"][aria-label="Red"]');
await p.keyboard.press('ArrowRight');
await p.waitForTimeout(200);
const focused = await p.evaluate(() => document.activeElement?.getAttribute('aria-label'));
check(
  'an arrow moves the focus without choosing',
  focused === 'Amber' && (await text('color')) === '#ef4444',
  `${focused} ${await text('color')}`,
);
await p.keyboard.press('Enter');
await p.waitForTimeout(200);
check(
  'Return chooses the focused option',
  (await text('color')) === '#f59e0b',
  await text('color'),
);
check('no page errors', logs.length === 0, logs.join(' | '));

await b.close();
server.close();
process.exit(bad ? 1 : 0);
