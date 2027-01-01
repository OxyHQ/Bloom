// node stay-filters.mjs <dist> <prefix> : BloomUI's housing filters in a real browser. The trigger names how many filters apply; the
// histogram's bars end where the slider's rail begins; a typed price is committed on leaving its field and
// an emptied area's end is open; the amenities fold after six (a chosen one past them staying) until "Show more"; a count, a floor
// and the switch choose; the footer stays at the foot of the surface and applies; the offering badges read their words.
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

const p = await (await b.newContext({ viewport: { width: 700, height: 900 } })).newPage();
const logs = [];
p.on('pageerror', (e) => logs.push(e.message));
await p.goto(`http://localhost:${port}/`);
await p.waitForTimeout(1500);

const state = () => p.evaluate(() => document.querySelector('[data-testid="state"]')?.textContent);
const has = (label) =>
  p.evaluate((label) => document.querySelector(`[aria-label="${label}"]`) !== null, label);

check('the trigger names how many filters apply', await has('Filters, 3 applied'));
check('a glyph trigger also announces how many filters apply', await has('Narrow, 2 applied'));

const meet = await p.evaluate(() => {
  const thumb = document.querySelector('[aria-label^="Minimum, "]');
  if (!thumb) return null;
  let region = thumb;
  while (region && Math.abs(region.getBoundingClientRect().height - 32) > 1)
    region = region.parentElement;
  // The histogram: the hidden row of eight bars.
  const row = [...document.querySelectorAll('[aria-hidden="true"]')].find(
    (n) => n.children.length === 8,
  );
  const bars = [...(row?.children ?? [])]
    .map((n) => n.getBoundingClientRect())
    .filter((r) => r.height > 0);
  const rail = region.getBoundingClientRect();
  return {
    bars: bars.length,
    barFoot: Math.max(...bars.map((r) => r.bottom)),
    railTop: rail.top + 13,
  };
});
check('eight histogram bars', meet && meet.bars === 8, JSON.stringify(meet));
check(
  'the bars end where the rail begins',
  meet && Math.abs(meet.barFoot - meet.railTop) <= 2,
  JSON.stringify(meet),
);

await p.click('input[aria-label="Minimum"]');
await p.keyboard.press('Control+A');
await p.keyboard.type('1512');
await p.keyboard.press('Tab');
await p.waitForTimeout(300);
check(
  'a typed price is snapped and committed on leaving',
  (await state())?.startsWith('1500-3000 '),
  await state(),
);
const areaMax = (await p.$$('input[aria-label="Maximum"]'))[1];
await areaMax.click();
await p.keyboard.type('120');
await p.keyboard.press('Enter');
await p.waitForTimeout(300);
check('an area keeps its open end', (await state())?.includes(' none-120 '), await state());

const amenities = () =>
  p.evaluate(() =>
    [...document.querySelectorAll('[aria-label="Amenities"] .bl-chip')].map((n) =>
      n.getAttribute('aria-label'),
    ),
  );
let shown = await amenities();
check(
  'the amenities fold after six, a chosen one past them staying',
  shown.length === 7 && shown[6] === 'Storage room',
  JSON.stringify(shown),
);
await p.click('text=Show more');
await p.waitForTimeout(200);
shown = await amenities();
check('"Show more" shows them all', shown.length === 11, JSON.stringify(shown));

await p.click('[role="radio"][aria-label="3"]');
await p.click('[aria-label="Top"]');
await p.click('[aria-label="Instant Book"]');
await p.waitForTimeout(300);
const s = (await state()) ?? '';
check('a count, a floor and the switch choose', s.includes(' 3 top true '), s);

const foot = await p.evaluate(() => {
  const n = [...document.querySelectorAll('[aria-label="Show 1,000+ homes"]')][0];
  let bar = n;
  while (bar && bar.getBoundingClientRect().width < 650) bar = bar.parentElement;
  return bar ? bar.getBoundingClientRect().bottom : null;
});
check(
  'the footer stays at the foot of the surface',
  foot !== null && Math.abs(foot - 900) <= 1,
  String(foot),
);
await p.click('[aria-label="Show 1,000+ homes"]');
await p.waitForTimeout(200);
check('the footer applies', (await state())?.endsWith(' 1'), await state());
check(
  'the offering badges read their words',
  await p.evaluate(
    () =>
      document.body.innerText.includes('For rent') && document.body.innerText.includes('For sale'),
  ),
);
check('no page errors', logs.length === 0, logs.join(' | '));

await b.close();
server.close();
process.exit(bad ? 1 : 0);
