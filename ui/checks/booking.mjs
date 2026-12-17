// node booking.mjs <dist> : BloomUI's TripCard in the browser. At 1280 an `auto` card lays its 176 by 132 photo beside the text, 16 apart
// and 12 in; at 320 the photo is the card's width at 3:2 over the text; a `vertical` card keeps it over at every width; a pressable card's
// action is its own press; no card draws a shadow. A price breakdown's discount reads "−$42", its rows are 12 apart, its total is
// semibold, and a pressable label is an underlined press.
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
const dist = process.argv[2];
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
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
const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`);
  if (!ok) bad++;
};
const near = (a, b, tolerance = 1) =>
  a !== undefined && b !== undefined && Math.abs(a - b) <= tolerance;

const measure = () => {
  const box = (e) => {
    if (!e) return undefined;
    const r = e.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  };
  const card = (id) => document.querySelector(`[data-testid="${id}"]`);
  // The card's photo: its first box with a 12 corner whose width is at least 100 and that is drawn (not hidden by its window).
  const photo = (root) =>
    root &&
    [...root.querySelectorAll('*')].find((e) => {
      const r = e.getBoundingClientRect();
      return r.width >= 100 && r.height >= 60 && getComputedStyle(e).borderTopLeftRadius === '12px';
    });
  const out = {};
  for (const id of ['auto', 'vertical', 'press']) {
    const c = card(id);
    out[id] = {
      card: box(c),
      photo: box(photo(c)),
      shadow: c ? getComputedStyle(c).boxShadow : undefined,
    };
  }
  return out;
};

for (const [w, h] of [
  [1280, 900],
  [320, 900],
]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(`http://localhost:${server.address().port}/`);
  await p.waitForTimeout(1500);
  const tag = `${w}x${h}`;
  const m = await p.evaluate(measure);
  check(
    `${tag}: the cards are drawn`,
    m.auto.card && m.vertical.card && m.press.card,
    JSON.stringify(m),
  );
  if (!m.auto.photo) {
    check(`${tag}: the auto card's photo is drawn`, false, JSON.stringify(m.auto));
    continue;
  }
  if (w >= 640) {
    check(
      `${tag}: auto, the photo 176 by 132 beside the text, 12 in`,
      near(m.auto.photo.width, 176) &&
        near(m.auto.photo.height, 132) &&
        near(m.auto.photo.left - m.auto.card.left, 12),
      JSON.stringify(m.auto),
    );
  } else {
    check(
      `${tag}: auto, the photo the card's width at 3:2 over the text`,
      near(m.auto.photo.width, m.auto.card.width - 24) &&
        near(m.auto.photo.height, (m.auto.card.width - 24) / 1.5),
      JSON.stringify(m.auto),
    );
  }
  check(
    `${tag}: vertical, the photo over the text at 3:2`,
    m.vertical.photo &&
      near(m.vertical.photo.height, m.vertical.photo.width / 1.5) &&
      near(m.vertical.photo.width, m.vertical.card.width - 24),
    JSON.stringify(m.vertical),
  );
  check(
    `${tag}: no card draws a shadow`,
    ['auto', 'vertical', 'press'].every((k) => m[k].shadow === 'none'),
    '',
  );
  await p.getByRole('button', { name: 'Message host' }).click();
  await p.waitForTimeout(200);
  const action = await p.evaluate(
    () => document.querySelector('[data-testid="pressed"]')?.textContent,
  );
  check(`${tag}: the action is its own press (${action})`, action === 'action', '');
  await p
    .getByRole('button', { name: 'Harbour flat, Dec 1 – 3, 2026' })
    .click({ position: { x: 4, y: 4 } });
  await p.waitForTimeout(200);
  const card = await p.evaluate(
    () => document.querySelector('[data-testid="pressed"]')?.textContent,
  );
  check(
    `${tag}: the card is one press named from its place and dates (${card})`,
    card === 'card',
    '',
  );
  const bd = await p.evaluate(() => {
    const root = document.querySelector('[data-testid="breakdown"]');
    if (!root) return undefined;
    const leaf = (t) =>
      [...root.querySelectorAll('*')].find(
        (e) => e.children.length === 0 && e.textContent.trim() === t,
      );
    const top = (t) => leaf(t)?.getBoundingClientRect().top;
    const fee = leaf('Cleaning fee');
    return {
      discount: !!leaf('−$42'),
      gap: top('Weekly discount') - top('$180 x 5 nights'),
      totalWeight: leaf('$918') && getComputedStyle(leaf('$918')).fontWeight,
      underline: fee && getComputedStyle(fee).textDecorationLine,
    };
  });
  check(`${tag}: the discount reads −$42`, bd?.discount === true, JSON.stringify(bd));
  check(`${tag}: rows 12 apart (a 20 line and 12)`, bd && near(bd.gap, 32, 2), JSON.stringify(bd));
  check(`${tag}: the total is semibold`, bd?.totalWeight === '600', JSON.stringify(bd));
  check(
    `${tag}: a pressable label is underlined`,
    /underline/.test(bd?.underline ?? ''),
    JSON.stringify(bd),
  );
  await p.getByRole('button', { name: 'Cleaning fee' }).click();
  await p.waitForTimeout(200);
  const fee = await p.evaluate(
    () => document.querySelector('[data-testid="pressed"]')?.textContent,
  );
  check(`${tag}: the label is a press (${fee})`, fee === 'fee', '');
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
