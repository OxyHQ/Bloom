// node calendars.mjs <dist> : BloomUI's CalendarView in the browser, at 1280 (xl) and 320 (dense). Its header titles the month and the
// switcher pages it; the grid is seven weekday columns over six weeks of day cards, each 128 tall at least at xl (76 in the compact grid)
// and 8 apart, flush (no gap) below sm; a day with five events draws the last four chips under "+1 more"; a chip is a press; no card draws a shadow.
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

// What the page draws: the grid's day cards (the boxes holding only a day number and maybe chips), by their number, under `root`.
const measure = (rootId) => {
  const root = document.querySelector(`[data-testid="${rootId}"]`);
  const box = (e) => {
    if (!e) return undefined;
    const r = e.getBoundingClientRect();
    return {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
      right: r.right,
      bottom: r.bottom,
    };
  };
  if (!root) return undefined;
  const texts = [...root.querySelectorAll('*')].filter(
    (e) => e.children.length === 0 && e.textContent.trim() !== '',
  );
  const byText = (t) => texts.filter((e) => e.textContent.trim() === t);
  // A day number's card: the nearest ancestor at least 60 tall (a day card is 72 at least).
  const card = (e) => {
    let at = e?.parentElement;
    while (at && at !== root && at.getBoundingClientRect().height < 60) at = at.parentElement;
    return at;
  };
  const days = [];
  for (const e of texts) {
    if (!/^\d{1,2}$/.test(e.textContent.trim())) continue;
    const c = card(e);
    if (c && c !== root)
      days.push({
        n: Number(e.textContent.trim()),
        box: box(c),
        shadow: getComputedStyle(c).boxShadow,
      });
  }
  return {
    root: box(root),
    weekdays: byText('Sun').map(box),
    days,
    more: byText('+1 more').map(box),
    chipTitles: ['One', 'Two', 'Three', 'Four', 'Five'].map((t) => byText(t).length),
    august: byText('August 2026').length,
    september: byText('September 2026').length,
  };
};

for (const [w, h] of [
  [1280, 900],
  [320, 800],
]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(`http://localhost:${server.address().port}/`);
  await p.waitForTimeout(1500);
  const tag = `${w}x${h}`;
  const m = await p.evaluate(measure, 'calendar');
  check(
    `${tag}: the calendar is drawn`,
    m !== undefined && m.days.length >= 42,
    JSON.stringify(m)?.slice(0, 400),
  );
  if (!m) continue;
  const wide = w >= 640;
  check(
    `${tag}: the header titles the month (August 2026)`,
    wide ? m.august >= 1 : true,
    JSON.stringify(m.august),
  );
  check(`${tag}: one Sunday column header`, m.weekdays.length === 1, JSON.stringify(m.weekdays));
  // The first week's seven cards, in order: the month's grid starts on Sunday, July 26.
  const week = m.days.slice(0, 7);
  check(
    `${tag}: seven cards a week, side by side, ${wide ? '8 apart' : 'flush'}`,
    week.length === 7 &&
      week.every((d, i) => i === 0 || near(d.box.left - week[i - 1].box.right, wide ? 8 : 0, 1)),
    JSON.stringify(week.map((d) => [d.n, d.box.left, d.box.right])),
  );
  check(
    `${tag}: every card ${wide ? '128' : '72'} tall at least`,
    m.days.every((d) => d.box.height >= (wide ? 128 : 72) - 0.5),
    JSON.stringify(m.days.map((d) => d.box.height)),
  );
  check(
    `${tag}: no card draws a shadow`,
    m.days.every((d) => d.shadow === 'none'),
    '',
  );
  check(
    `${tag}: five events draw the last four chips under "+1 more"`,
    m.more.length === 1 &&
      m.chipTitles.filter((n) => n === 1).length === 4 &&
      m.chipTitles[0] === 0,
    JSON.stringify({ more: m.more, chips: m.chipTitles }),
  );
  check(
    `${tag}: the block is 1300 wide at most`,
    m.root.width <= 1300 + 0.5,
    JSON.stringify(m.root),
  );
  // A chip is a press: it reports its event.
  await p.getByText('Standup', { exact: true }).first().click();
  await p.waitForTimeout(200);
  const picked = await p.evaluate(
    () => document.querySelector('[data-testid="picked"]')?.textContent,
  );
  check(`${tag}: pressing a chip selects its event (${picked})`, picked === 'a', '');
  // The compact grid's cards are 76 tall at least.
  const c = await p.evaluate(measure, 'compact');
  check(
    `${tag}: the compact grid's cards are 76 tall at least`,
    c && c.days.length >= 42 && c.days.every((d) => d.box.height >= 76 - 0.5),
    JSON.stringify(c?.days.map((d) => d.box.height)),
  );
  if (wide) {
    await p.getByRole('button', { name: 'Next month' }).first().click();
    await p.waitForTimeout(300);
    const n = await p.evaluate(measure, 'calendar');
    check(
      `${tag}: Next month pages to September 2026`,
      n && n.september >= 1,
      JSON.stringify(n?.september),
    );
  }
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
