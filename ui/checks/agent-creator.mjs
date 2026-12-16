// node agent-creator.mjs <dist> <prefix> : BloomUI's agent editor as the editor it was ported from lays it out, in a real browser.
// The stage: twelve 34 eye chips whose centres are 116 from the orbit's, about the 162 live avatar's centre; the colour row a 38 tall
// capsule of ten 26 swatches; the details card's rows 52 tall (the description's at least 82) with their 96 wide label column. Then
// choosing other eyes writes the look and undo brings the first ones back.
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

const p = await (await b.newContext({ viewport: { width: 420, height: 900 } })).newPage();
const logs = [];
p.on('pageerror', (e) => logs.push(e.message));
await p.goto(`http://localhost:${port}/`);
await p.waitForTimeout(1500);

const boxes = (selector) =>
  p.evaluate(
    (selector) =>
      [...document.querySelectorAll(selector)]
        .map((n) => {
          const r = n.getBoundingClientRect();
          return {
            label: n.getAttribute('aria-label'),
            x: r.left,
            y: r.top,
            w: r.width,
            h: r.height,
          };
        })
        .filter((r) => r.w > 0),
    selector,
  );

const orbit = (await boxes('[aria-label="Agent emotion"]'))[0];
const chips = await boxes('[aria-label="Agent emotion"] [role="radio"]');
check(
  'the orbit is 268 square',
  orbit && near(orbit.w, 268) && near(orbit.h, 268),
  JSON.stringify(orbit),
);
check('twelve eye chips', chips.length === 12, String(chips.length));
if (orbit) {
  const cx = orbit.x + orbit.w / 2;
  const cy = orbit.y + orbit.h / 2;
  const off = chips.filter(
    (c) => !near(c.w, 34) || !near(Math.hypot(c.x + c.w / 2 - cx, c.y + c.h / 2 - cy), 116, 1.5),
  );
  check(
    "each chip is 34 across, its centre 116 from the orbit's",
    off.length === 0,
    JSON.stringify(off),
  );
  const avatar = (await boxes('[aria-label="Muse, live avatar preview"]'))[0];
  check(
    "the 162 avatar shares the orbit's centre",
    avatar &&
      near(avatar.w, 162) &&
      near(avatar.x + avatar.w / 2, cx) &&
      near(avatar.y + avatar.h / 2, cy),
    JSON.stringify(avatar),
  );
}
const colors = (await boxes('[aria-label="Avatar color"]'))[0];
const swatches = await boxes('[aria-label="Avatar color"] [role="button"]');
check('the colour row is 38 tall', colors && near(colors.h, 38), JSON.stringify(colors));
check(
  'ten 26 swatches',
  swatches.length === 10 && swatches.every((s) => near(s.w, 26) && near(s.h, 26)),
  JSON.stringify(swatches),
);
const shapes = await boxes('[aria-label="Avatar shape"] [role="option"]');
check(
  'nine 56 body slots on the wheel',
  shapes.length === 9 && shapes.every((s) => near(s.w, 56)),
  JSON.stringify(shapes),
);
const rows = await p.evaluate(() =>
  ['Name', 'Label', 'Description'].map((name) => {
    const text = [...document.querySelectorAll('.bl-text')].find(
      (n) => n.textContent.trim() === name,
    );
    const row = text?.parentElement;
    const r = row?.getBoundingClientRect();
    const t = text?.getBoundingClientRect();
    return { name, h: r?.height ?? 0, label: t?.width ?? 0 };
  }),
);
check(
  'Name and Label rows are 52 tall',
  near(rows[0].h, 52) && near(rows[1].h, 52),
  JSON.stringify(rows),
);
check('the description row is at least 82 tall', rows[2].h >= 81, JSON.stringify(rows));
check(
  'the label column is 96 wide',
  rows.every((r) => near(r.label, 96)),
  JSON.stringify(rows),
);

await p.click('[aria-label="Dots"]');
await p.waitForTimeout(300);
const chosen = await p.evaluate(() =>
  [...document.querySelectorAll('[aria-label="Agent emotion"] [role="radio"]')]
    .filter(
      (n) =>
        n.getAttribute('aria-checked') === 'true' || n.getAttribute('aria-selected') === 'true',
    )
    .map((n) => n.getAttribute('aria-label')),
);
check(
  'choosing eyes chooses them',
  chosen.length === 1 && chosen[0] === 'Dots',
  JSON.stringify(chosen),
);
const undo = await p.evaluate(() => {
  const n = document.querySelector('[aria-label="Undo"]');
  return n && !n.hasAttribute('disabled') && n.getAttribute('aria-disabled') !== 'true';
});
check('the edit can be undone', undo);
await p.click('[aria-label="Undo"]');
await p.waitForTimeout(300);
const back = await p.evaluate(() =>
  [...document.querySelectorAll('[aria-label="Agent emotion"] [role="radio"]')]
    .filter(
      (n) =>
        n.getAttribute('aria-checked') === 'true' || n.getAttribute('aria-selected') === 'true',
    )
    .map((n) => n.getAttribute('aria-label')),
);
check(
  'undo brings the first eyes back',
  back.length === 1 && back[0] === 'Oval',
  JSON.stringify(back),
);
check('no page errors', logs.length === 0, logs.join(' | '));

await b.close();
server.close();
process.exit(bad ? 1 : 0);
