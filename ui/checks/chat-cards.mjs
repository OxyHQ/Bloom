// node chat-cards.mjs <dist> : the chat cards (ChartCards' LineChartCard and ChartStatTiles, AgentLog's TaskList and WebSearch) in a browser, wide and narrow.
// It reads what is drawn: the line card's plot box and its value axis' labels on their ticks, the hovered point in its header; the stat tiles' rows (three
// or two to a row, the last row's tiles sharing its width); the logs' tree guide (a 12 × 14.5 corner per row with a 6 corner, a 1 trunk down every row but a
// list's last, the bridge from a glyph to the list under it), the sources' toggle and its links; and a log that ticks by itself, its working line gone once it lands.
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
const near = (a, b, by = 1) =>
  typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= by;

// What a card draws, read in the page: the boxes of the visible elements whose own text is one of `words`, the plot, the guide's corners and lines.
const READ = (id) => {
  const root = document.querySelector(`[data-testid="${id}"]`);
  if (!root) return null;
  const box = (e) => {
    const r = e.getBoundingClientRect();
    return {
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    };
  };
  const shown = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  const texts = {};
  for (const e of root.querySelectorAll('*')) {
    if (!shown(e) || e.children.length > 0) continue;
    const t = e.textContent.trim();
    if (t && !(t in texts)) texts[t] = box(e);
  }
  const all = [...root.querySelectorAll('*')].filter(shown);
  const css = (e) => getComputedStyle(e);
  const corners = all
    .filter(
      (e) =>
        css(e).borderBottomLeftRadius === '6px' &&
        css(e).borderRightWidth === '0px' &&
        css(e).borderLeftWidth === '1px' &&
        css(e).borderBottomWidth === '1px',
    )
    .map(box);
  const lines = all
    .filter(
      (e) =>
        Math.round(e.getBoundingClientRect().width) === 1 &&
        e.children.length === 0 &&
        css(e).backgroundColor !== 'rgba(0, 0, 0, 0)',
    )
    .map(box);
  const plot = root.querySelector('.bl-chart-plot');
  // A tile: the box around a tile's label with the tiles' 10 corner.
  const tile = (label) => {
    let e = [...root.querySelectorAll('*')].find(
      (x) => shown(x) && x.children.length === 0 && x.textContent.trim() === label,
    );
    while (e && e !== root && css(e).borderTopLeftRadius !== '10px') e = e.parentElement;
    return e && e !== root ? box(e) : null;
  };
  return {
    root: box(root),
    texts,
    corners,
    lines,
    plot: plot ? box(plot) : null,
    tiles: ['Best day', 'Average', 'Total', 'Returns', 'Refunds'].map(tile),
  };
};

for (const [w, h] of [
  [1280, 900],
  [390, 844],
]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(`http://localhost:${server.address().port}/`);
  await p.waitForTimeout(1500);
  const tag = `${w}x${h}`;
  const read = (id) => p.evaluate(READ, id);

  // The line card: its plot box 191 tall (221 less the X axis' 30), its value axis' labels on their ticks (the top one pulled 9 down, each label's top
  // 8 over its tick), its trailing end 8 from the plot.
  const line = await read('line-card');
  check(`${tag} line card: drawn`, line?.plot, JSON.stringify(line?.root));
  if (line?.plot) {
    const top = line.texts.$20K;
    const floor = line.texts.$0;
    check(
      `${tag} line card: the plot is 191 tall`,
      near(line.plot.height, 191),
      JSON.stringify(line.plot),
    );
    check(
      `${tag} line card: the axis' top label sits 1 under the plot's top (its centre 9)`,
      top && near(top.top - line.plot.top, 1, 1.5),
      JSON.stringify(top),
    );
    check(
      `${tag} line card: the 0 label's top is 8 over the floor (183 under the plot's top)`,
      floor && near(floor.top - line.plot.top, 183, 1.5),
      JSON.stringify(floor),
    );
    check(
      `${tag} line card: the labels end 8 before the plot`,
      floor && near(line.plot.left - floor.right, 8, 1.5),
      JSON.stringify({ floor, plot: line.plot }),
    );
    check(
      `${tag} line card: the first and last months under the plot`,
      line.texts.Jan && line.texts.Jul && line.texts.Jan.top >= line.plot.bottom + 12,
      JSON.stringify({ jan: line.texts.Jan, jul: line.texts.Jul }),
    );
    check(
      `${tag} line card: the period switcher`,
      line.texts.Monthly && line.texts.Weekly,
      JSON.stringify(Object.keys(line.texts)),
    );
    // Hovering the last point: its month's full name and its value in the header.
    await p.mouse.move(line.plot.right - 8, line.plot.top + line.plot.height / 2);
    await p.waitForTimeout(300);
    const hovered = await read('line-card');
    check(
      `${tag} line card: hovering the last point names its month and its value`,
      hovered.texts.July && hovered.texts['$18,240'],
      JSON.stringify(Object.keys(hovered.texts)),
    );
    await p.mouse.move(1, 1);
    await p.waitForTimeout(300);
  }

  // The tiles: three to a row from 640 up (5 is 3 + 2), two below it (5 is 2 + 2 + 1), the last row's tiles sharing its width.
  const stats = await read('line-card-stats');
  const [a, b2, c, d, e] = stats?.tiles ?? [];
  check(`${tag} tiles: all drawn`, a && b2 && c && d && e, JSON.stringify(stats?.tiles));
  if (a && b2 && c && d && e) {
    if (w >= 640) {
      check(
        `${tag} tiles: three in the first row, equal`,
        near(a.top, c.top) && near(a.width, c.width) && near(b2.left - a.right, 8),
        JSON.stringify([a, b2, c]),
      );
      check(
        `${tag} tiles: the last row's two share its width`,
        near(d.top, e.top) && d.top > a.bottom && near(d.width, (c.right - a.left - 8) / 2),
        JSON.stringify([d, e]),
      );
    } else {
      check(
        `${tag} tiles: two to a row`,
        near(a.top, b2.top) && c.top > a.bottom && near(c.top, d.top),
        JSON.stringify([a, b2, c, d]),
      );
      check(
        `${tag} tiles: the odd last tile spans its row`,
        near(e.width, b2.right - a.left),
        JSON.stringify([a, b2, e]),
      );
    }
    check(
      `${tag} tiles: 8 apart down`,
      // The second row starts at the fourth tile from 640 up, at the third below it.
      near((w >= 640 ? d : c).top - a.bottom, 8),
      JSON.stringify([a, c, d]),
    );
  }

  // The task list: a corner per step shown (2 + 1), a trunk down the first task's first step only (each task's last step ends its guide).
  const tasks = await read('task-list');
  check(
    `${tag} task list: the titles once their steps landed`,
    tasks?.texts['Found project files'] && tasks?.texts['Ran the tests'],
    JSON.stringify(Object.keys(tasks?.texts ?? {})),
  );
  check(
    `${tag} task list: a corner per step`,
    tasks?.corners.length === 3,
    JSON.stringify(tasks?.corners),
  );
  check(
    `${tag} task list: each corner 12 wide and 14.5 tall`,
    tasks?.corners.every((c2) => near(c2.width, 12, 0.5) && near(c2.height, 14.5, 0.6)),
    JSON.stringify(tasks?.corners),
  );
  const trunks = (tasks?.lines ?? []).filter((l) => l.height > 15);
  check(
    `${tag} task list: one trunk, down the first step`,
    trunks.length === 1 &&
      near(trunks[0].top, tasks.corners[0].top) &&
      near(trunks[0].left, tasks.corners[0].left),
    JSON.stringify({ trunks, corners: tasks?.corners }),
  );
  check(
    `${tag} task list: the chips after their step's words`,
    tasks?.texts['package.json'] && tasks.texts['package.json'].left > tasks.texts.Reading.right,
    JSON.stringify(tasks?.texts),
  );

  // The web search: corners for its two steps and the sources' row; the trail's trunk; the bridges from the heading's glyph and the step's down to their lists.
  const search = await read('web-search');
  check(
    `${tag} web search: a corner per step and one for the sources`,
    search?.corners.length === 3,
    JSON.stringify(search?.corners),
  );
  check(
    `${tag} web search: the overflow count`,
    search?.texts['+2'],
    JSON.stringify(Object.keys(search?.texts ?? {})),
  );
  const [first] = search?.corners ?? [];
  const bridge = (search?.lines ?? []).find(
    (l) => first && near(l.bottom, first.top) && near(l.left, first.left),
  );
  check(
    `${tag} web search: the heading's bridge meets the trail's first corner`,
    bridge,
    JSON.stringify({ lines: search?.lines, corners: search?.corners }),
  );
  await p.click('[data-testid="web-search"] >> text=Sources');
  await p.waitForTimeout(800);
  const open = await read('web-search');
  check(
    `${tag} web search: open, every source's link`,
    open.texts['The best graphics cards'] && open.texts['And more'] && !open.texts['+2'],
    JSON.stringify(Object.keys(open.texts)),
  );
  check(
    `${tag} web search: the domain from the small window up`,
    w >= 640 ? !!open.texts['www.pcgamer.com'] : !open.texts['www.pcgamer.com'],
    JSON.stringify(Object.keys(open.texts)),
  );

  // The log that ticks by itself: its step landed and its working line gone (320 ms, then one tick of 850).
  await p.waitForTimeout(1200);
  const ticker = await read('web-search-ticker');
  check(
    `${tag} ticking search: its step landed, its working line gone`,
    ticker?.texts['Searched the web'] && !ticker.texts.Working,
    JSON.stringify(Object.keys(ticker?.texts ?? {})),
  );
  await p.close();
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
