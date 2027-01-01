// node home-search.mjs <dist> <prefix> : BloomUI's housing search as the search it was ported from lays it out, in a real browser.
// The wide bar is 66 tall with 1 by 32 separators; opening its first segment drops the panel 12 under the bar at its start, hides the
// separator beside it and widens the search button; the arrows step over a disabled destination and Return chooses one; the last
// segment's panel sits at the bar's end and a middle one's at its centre, and Escape closes it. The narrow
// pill is 56 tall; the search's property tiles are at least 92 tall, four to a row, and toggle; the listing's at least 112, one chosen;
// a saved search's header and buttons are named after it.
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

const p = await (await b.newContext({ viewport: { width: 900, height: 1000 } })).newPage();
const logs = [];
p.on('pageerror', (e) => logs.push(e.message));
await p.goto(`http://localhost:${port}/`);
await p.waitForTimeout(1500);

const box = (selector) =>
  p.evaluate((selector) => {
    const n = document.querySelector(selector);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom };
  }, selector);
const boxes = (selector) =>
  p.evaluate(
    (selector) =>
      [...document.querySelectorAll(selector)]
        .map((n) => {
          const r = n.getBoundingClientRect();
          return {
            label: n.getAttribute('aria-label'),
            checked: n.getAttribute('aria-checked'),
            selected: n.getAttribute('aria-selected'),
            x: r.left,
            y: r.top,
            w: r.width,
            h: r.height,
          };
        })
        .filter((r) => r.w > 0),
    selector,
  );
// The bar: the box the segments' presses sit in, 66 tall.
const location = '[aria-label="Location, Search city or area"]';
const bar = await p.evaluate((location) => {
  // Up from the segment's press (inside the bar's hairline) to the bar.
  let n = document.querySelector(location);
  while (n && n.getBoundingClientRect().height < 65) n = n.parentElement;
  if (!n) return null;
  const r = n.getBoundingClientRect();
  const lines = [...n.querySelectorAll('[aria-hidden="true"]')]
    .map((s) => ({ r: s.getBoundingClientRect(), bg: getComputedStyle(s).backgroundColor }))
    .filter((s) => s.r.width > 0 && s.r.width <= 1.5 && s.r.height > 20)
    .map((s) => ({ w: s.r.width, h: s.r.height, bg: s.bg }));
  return { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom, lines };
}, location);
check('the bar is 66 tall', bar && near(bar.h, 66), JSON.stringify(bar));
check(
  'two separators, 1 by 32',
  bar && bar.lines.length === 2 && bar.lines.every((l) => near(l.w, 1, 0.5) && near(l.h, 32)),
  JSON.stringify(bar?.lines),
);
const searchAtRest = await box('[aria-label="Search"][role="button"], button[aria-label="Search"]');
check(
  'the search button is round at rest',
  searchAtRest && near(searchAtRest.w, searchAtRest.h),
  JSON.stringify(searchAtRest),
);

await p.click(location);
await p.waitForTimeout(400);
const panel = await box('[role="dialog"].bl-popover');
check('opening a segment drops its panel', panel !== null);
if (panel && bar) {
  check('the panel is 12 under the bar', near(panel.y - bar.b, 12, 1.5), `${panel.y} ${bar.b}`);
  check(
    "the first segment's panel sits at the bar's start",
    near(panel.x, bar.x, 1.5),
    `${panel.x} ${bar.x}`,
  );
}
const lit = await p.evaluate((location) => {
  let n = document.querySelector(location);
  while (n && n.getBoundingClientRect().height < 65) n = n.parentElement;
  const lines = [...(n ?? document).querySelectorAll('[aria-hidden="true"]')]
    .map((s) => ({ r: s.getBoundingClientRect(), bg: getComputedStyle(s).backgroundColor }))
    .filter((s) => s.r.width > 0 && s.r.width <= 1.5 && s.r.height > 20);
  return lines.map((s) => s.bg);
}, location);
check(
  'the separator beside the open segment hides',
  lit.length === 2 &&
    /rgba\(0, 0, 0, 0\)|transparent/.test(lit[0]) &&
    !/rgba\(0, 0, 0, 0\)|transparent/.test(lit[1]),
  JSON.stringify(lit),
);
const searchOpen = await box('[aria-label="Search"][role="button"], button[aria-label="Search"]');
check(
  'the search button widens to its word while a segment is open',
  searchOpen && searchAtRest && searchOpen.w > searchAtRest.w + 20,
  JSON.stringify(searchOpen),
);

const options = () => boxes('[role="listbox"] [role="option"]');
const rows = await options();
check('three destinations', rows.length === 3, JSON.stringify(rows));
await p.focus('[role="listbox"]');
await p.keyboard.press('ArrowDown');
await p.waitForTimeout(200);
const highlighted = (await options()).filter((r) => r.selected === 'true').map((r) => r.label);
check(
  'the down arrow steps over the disabled row',
  highlighted.length === 1 && highlighted[0] === 'Old Halden, Norway',
  JSON.stringify(highlighted),
);
await p.keyboard.press('ArrowUp');
await p.waitForTimeout(200);
const wrapped = (await options()).filter((r) => r.selected === 'true').map((r) => r.label);
check('the up arrow goes round', wrapped[0] === 'Bergen, Norway', JSON.stringify(wrapped));
await p.keyboard.press('Enter');
await p.waitForTimeout(400);
const chosen = await p.evaluate(
  () => document.querySelector('[data-testid="chosen"]')?.textContent,
);
check('Return chooses the highlighted destination', chosen === 'Bergen', String(chosen));
check('choosing closes the panel', (await box('[role="dialog"].bl-popover')) === null);

// The last segment's panel sits at the bar's end, and moves to the centre when the middle one is opened next.
await p.click('[aria-label="Budget, Add budget"]');
await p.waitForTimeout(400);
const end = await box('[role="dialog"].bl-popover');
check(
  "the last segment's panel sits at the bar's end",
  end && bar && near(end.r, bar.x + bar.w, 1.5),
  JSON.stringify(end),
);
await p.click('[aria-label="Move-in, Add date"]');
await p.waitForTimeout(400);
const middle = await box('[role="dialog"].bl-popover');
check(
  "a middle segment's panel sits at the bar's centre",
  middle && bar && near(middle.x + middle.w / 2, bar.x + bar.w / 2, 1.5),
  JSON.stringify(middle),
);
await p.keyboard.press('Escape');
await p.waitForTimeout(300);
check('Escape closes the panel', (await box('[role="dialog"].bl-popover')) === null);

const compact = await p.evaluate(() => {
  let n = document.querySelector('[aria-label="Where to?, Anywhere · Any week · Add guests"]');
  while (n && n.getBoundingClientRect().height < 55) n = n.parentElement;
  return n ? n.getBoundingClientRect().height : null;
});
check('the narrow pill is 56 tall', compact !== null && near(compact, 56), String(compact));

const tiles = await boxes('[role="checkbox"]');
check('eight search tiles', tiles.length === 8, String(tiles.length));
check(
  'every search tile is at least 92 tall',
  tiles.every((t) => t.h >= 91.5),
  JSON.stringify(tiles.map((t) => t.h)),
);
check(
  'four search tiles to a row',
  tiles.length === 8 && near(tiles[3].y, tiles[0].y) && tiles[4].y > tiles[0].y + 50,
);
await p.click('[role="checkbox"][aria-label="Room"]');
await p.waitForTimeout(200);
const picked = (await boxes('[role="checkbox"]'))
  .filter((t) => t.checked === 'true')
  .map((t) => t.label);
check(
  'choosing a type adds it',
  JSON.stringify(picked) === '["House","Room"]',
  JSON.stringify(picked),
);

const radios = await boxes('[role="radio"]');
check('nine listing tiles', radios.length === 9, String(radios.length));
check(
  'every listing tile is at least 112 tall',
  radios.every((t) => t.h >= 111.5),
  JSON.stringify(radios.map((t) => t.h)),
);
await p.click('[role="radio"][aria-label="Studio"]');
await p.waitForTimeout(200);
const kind = (await boxes('[role="radio"]'))
  .filter((t) => t.checked === 'true')
  .map((t) => t.label);
check(
  'a listing has exactly one type',
  JSON.stringify(kind) === '["Studio"]',
  JSON.stringify(kind),
);

check(
  'the saved search opens by its name',
  (await box('[aria-label="2-bed flats in Old Halden, 3 new"]')) !== null,
);
check(
  'its edit button is named after it',
  (await box('[aria-label="Edit 2-bed flats in Old Halden"]')) !== null,
);
check(
  'its delete button is named after it',
  (await box('[aria-label="Delete 2-bed flats in Old Halden"]')) !== null,
);
// The guests: a child brings an adult, and adults and children stop at the cap.
const guests = () =>
  p.evaluate(() => document.querySelector('[data-testid="guests"]')?.textContent);
const plus = async (row) => {
  const buttons = await p.$$('[aria-label="Increase"]');
  await buttons[row].click();
  await p.waitForTimeout(150);
};
await plus(1);
check('a child brings an adult', (await guests()) === '1 1 0 0', await guests());
await plus(1);
check('adults and children stop at the cap', (await guests()) === '1 2 0 0', await guests());
const capped = await p.evaluate(() => {
  const b = document.querySelectorAll('[aria-label="Increase"]');
  return [b[0], b[1]].map(
    (n) => n?.disabled === true || n?.getAttribute('aria-disabled') === 'true',
  );
});
check(
  "at the cap the adults' and children's plus are off",
  capped[0] && capped[1],
  JSON.stringify(capped),
);
await plus(2);
check('an infant rides free', (await guests()) === '1 2 1 0', await guests());
await plus(3);
check('a pet counts up to its own limit', (await guests()) === '1 2 1 1', await guests());
const petCapped = await p.evaluate(() => {
  const n = document.querySelectorAll('[aria-label="Increase"]')[3];
  return n?.disabled === true || n?.getAttribute('aria-disabled') === 'true';
});
check("at its limit the pets' plus is off", petCapped, String(petCapped));
check(
  "the app's own line for pets is drawn",
  await p.evaluate(() => document.body.textContent.includes('Cats, dogs and other pets')),
);
const preview = p.locator('[data-testid="preview"]');
const other = p.locator('[data-testid="other-preview"]');
const includes = async (pane, text) => (await pane.innerText()).includes(text);
check(
  'the host starts with a read-only card and a price',
  (await includes(preview, 'Draft loft')) &&
    (await includes(preview, '€850')) &&
    (await includes(preview, 'Choose a cover photo')) &&
    !(await includes(preview, 'Sunlit living room')) &&
    (await preview.locator('a, [aria-label="Save"]').count()) === 0,
);
await preview.getByText('Page', { exact: true }).click();
check(
  'the host can show the same price and description in page mode',
  (await includes(preview, 'Sunlit living room')) &&
    (await includes(preview, '€850')) &&
    (await includes(preview, 'Choose a cover photo')),
);
check('a host can replace the page', await includes(other, 'Custom page: Cottage'));
await other.getByText('Card', { exact: true }).click();
check(
  'an uncontrolled preview changes only its own mode',
  !(await includes(other, 'Custom page: Cottage')) &&
    (await includes(other, 'Cottage')) &&
    (await includes(preview, 'Sunlit living room')),
);
await preview.getByText('Card', { exact: true }).click();
check('the host can return to the card', !(await includes(preview, 'Sunlit living room')));
check('no page errors', logs.length === 0, logs.join(' | '));

await b.close();
server.close();
process.exit(bad ? 1 : 0);
