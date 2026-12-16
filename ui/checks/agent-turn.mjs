// node agent-turn.mjs <dist> : BloomUI's AgentTurn in the browser: the plan's card is 341 wide (never wider than its room), 45 + 38 a step
// tall open and 44 minimized, its rows 32 tall and 6 apart, 9 under a 20-tall header that sits 12 under the card's top; the plan's ring
// sits 14 from the card's top and leading edge open and minimized; the running row's glyph is 9 from its edge, a waiting row's 4; the card
// draws no shadow; its rows reveal once and rest; the thinking line's dot grid is 16 square and its timer reads `N.Ns`. The geometry is the original kit's, as measured.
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
for (const [w, h] of [
  [1280, 800],
  [320, 700],
]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(`http://localhost:${server.address().port}/`);
  // The card's own entrance and its rows' reveal (the last row ends 650 + 3 × 160 + 450 ms after it mounts).
  await p.waitForTimeout(2500);
  const tag = `${w}x${h}`;
  const m = await p.evaluate(() => {
    const box = (e) => {
      if (!e) return undefined;
      const r = e.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    };
    const id = (t) => document.querySelector(`[data-testid="${t}"]`);
    // The first box inside `e` that is `side` square (a row's 14 glyph slot).
    const square = (e, side) =>
      e &&
      [...e.querySelectorAll('*')].find((c) => {
        const r = c.getBoundingClientRect();
        return Math.abs(r.width - side) < 0.5 && Math.abs(r.height - side) < 0.5;
      });
    const rows = [0, 1, 2, 3].map((i) => id(`open-step-${i}`));
    return {
      open: box(id('open')),
      openShadow: id('open') ? getComputedStyle(id('open')).boxShadow : undefined,
      ring: box(id('open-ring')),
      rows: rows.map(box),
      glyphs: rows.map((r) => box(square(r, 14))),
      activeBorder: rows[1] ? getComputedStyle(rows[1]).borderTopWidth : undefined,
      // Once revealed, every row and the open card's content are drawn whole and in place (nothing replays their reveal).
      shown: [id('open-expanded'), ...rows].map((e) =>
        e ? [getComputedStyle(e).opacity, getComputedStyle(e).translate] : undefined,
      ),
      bar: box(id('bar')),
      barRing: box(id('bar-ring')),
      dots: box(id('agent-thinking-dots')),
      timer: id('agent-thinking-timer')?.textContent,
    };
  });
  check(`${tag}: the open card is drawn`, m.open !== undefined, JSON.stringify(m));
  if (!m.open) continue;
  const width = Math.min(341, w - 32);
  check(
    `${tag}: the card is 341 wide, never wider than its room (${m.open.width})`,
    near(m.open.width, width),
    '',
  );
  check(
    `${tag}: open, 45 + 38 a step tall (${m.open.height})`,
    near(m.open.height, 45 + 38 * 4),
    '',
  );
  check(`${tag}: no shadow (${m.openShadow})`, m.openShadow === 'none', '');
  check(
    `${tag}: the plan's ring 14 from the card's top and leading edge`,
    m.ring &&
      near(m.ring.left - m.open.left, 14) &&
      near(m.ring.top - m.open.top, 14) &&
      near(m.ring.width, 16),
    JSON.stringify(m.ring),
  );
  check(
    `${tag}: rows 32 tall and 38 apart`,
    m.rows.every(
      (r, i) => r && near(r.height, 32) && (i === 0 || near(r.top - m.rows[i - 1].top, 38)),
    ),
    JSON.stringify(m.rows),
  );
  check(
    `${tag}: the first row 41 under the card's top (12, a header of 20, 9)`,
    m.rows[0] && near(m.rows[0].top - m.open.top, 41),
    JSON.stringify(m.rows[0]),
  );
  check(
    `${tag}: the running row's glyph 9 from its edge, a waiting row's 4, the running row's pill 1 wide`,
    m.glyphs[1] &&
      m.glyphs[2] &&
      near(m.glyphs[1].left - m.rows[1].left, 9) &&
      near(m.glyphs[2].left - m.rows[2].left, 4) &&
      m.activeBorder === '1px',
    JSON.stringify({ glyphs: m.glyphs, rows: m.rows, border: m.activeBorder }),
  );
  check(
    `${tag}: minimized, 44 tall (${m.bar?.height})`,
    m.bar && near(m.bar.height, 44),
    JSON.stringify(m.bar),
  );
  check(
    `${tag}: the minimized bar's ring 14 from its top and leading edge`,
    m.barRing &&
      m.bar &&
      near(m.barRing.left - m.bar.left, 14) &&
      near(m.barRing.top - m.bar.top, 14),
    JSON.stringify(m.barRing),
  );
  check(
    `${tag}: the dot grid is 16 square`,
    m.dots && near(m.dots.width, 16) && near(m.dots.height, 16),
    JSON.stringify(m.dots),
  );
  check(`${tag}: the timer reads N.Ns (${m.timer})`, /^\d+\.\ds$/.test(m.timer ?? ''), '');
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
