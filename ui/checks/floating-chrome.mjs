// node floating-chrome.mjs <dist> : a list's floating view (`.floatingContent`, an "N new posts" pill) hangs from the foot of a row that says it is top chrome
// (`.floatingContentAnchor()`, Mention's "What's new?" composer under Home's tabs) while that row is on screen, and from the foot of the stuck tabs once the
// composer has gone up under them: at the page's top, with the tabs stuck and the composer still below them, with the composer under the tabs, and far down,
// at a desktop and a phone width. The browser places it (anchor positioning and a sticky line); nothing is measured by a script.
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
for (const [w, h] of [
  [1280, 800],
  [390, 844],
]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(`http://localhost:${server.address().port}/`);
  await p.waitForTimeout(1000);
  const tag = `${w}x${h}`;
  // The tabs the list pins, the composer's row, the pill and the screen's top toolbar, in the window's coordinates.
  const boxes = () =>
    p.evaluate(() => {
      const box = (e) => {
        const r = e?.getBoundingClientRect();
        return r && r.height > 0 ? { top: r.top, bottom: r.bottom } : null;
      };
      return {
        tabs: box(document.querySelector('.bl-vlist-row[data-pinned] > [data-sticky="top"]')),
        composer: box(document.querySelector('.bl-vlist-row[data-chrome]')),
        pill: box(document.querySelector('.bl-vlist-floating > *')),
        toolbar: box(document.querySelector('.bl-top-toolbar')),
      };
    });
  const at = (s, label, want, wantLabel) => {
    const d = JSON.stringify(s);
    check(
      `${tag} ${label}: the tabs and the pill are drawn`,
      s.tabs !== null && s.pill !== null,
      d,
    );
    if (!s.tabs || !s.pill) return;
    check(
      `${tag} ${label}: the pill hangs from ${wantLabel} (${s.pill.top.toFixed(1)} at ${want?.toFixed(1)})`,
      want !== undefined && Math.abs(s.pill.top - want) <= 1,
      d,
    );
    check(
      `${tag} ${label}: the pill is never over the tabs (${s.pill.top.toFixed(1)} >= ${s.tabs.bottom.toFixed(1)})`,
      s.pill.top >= s.tabs.bottom - 1,
      d,
    );
    if (s.composer && s.composer.bottom > s.tabs.bottom)
      check(
        `${tag} ${label}: the pill is never over the composer while it is on screen (${s.pill.top.toFixed(1)} >= ${s.composer.bottom.toFixed(1)})`,
        s.pill.top >= s.composer.bottom - 1,
        d,
      );
  };
  const scroll = async (by) => {
    await p.mouse.move(w / 2, h / 2);
    await p.mouse.wheel(0, by);
    await p.waitForTimeout(400);
    return boxes();
  };
  // The page at its top, the first frame's place: the tabs in the flow under the stories, the composer under them, the pill under the composer.
  const top = await boxes();
  at(top, 'at the top', top.composer?.bottom, "the composer's foot");
  if (!top.tabs || !top.composer || !top.toolbar) {
    check(`${tag} the page has its tabs, composer and toolbar`, false, JSON.stringify(top));
    await p.close();
    continue;
  }
  const stuckFoot = top.toolbar.bottom + (top.tabs.bottom - top.tabs.top);
  // Scrolled until the tabs are stuck and the composer's foot is 30 below theirs: still under the composer.
  const below = await scroll(top.composer.bottom - stuckFoot - 30);
  check(
    `${tag} the tabs are stuck (${below.tabs?.top.toFixed(1)} at the toolbar's foot ${below.toolbar?.bottom.toFixed(1)})`,
    below.tabs !== null && Math.abs(below.tabs.top - below.toolbar.bottom) <= 1,
    JSON.stringify(below),
  );
  at(below, 'the composer below the stuck tabs', below.composer?.bottom, "the composer's foot");
  // 60 more: the composer's foot is under the tabs, so the pill is under the tabs.
  const under = await scroll(60);
  at(under, 'the composer gone under the tabs', under.tabs?.bottom, "the tabs' foot");
  // Far down, the composer long gone: under the tabs, as without it.
  const far = await scroll(1500);
  at(far, 'far down', far.tabs?.bottom, "the tabs' foot");
  // Back up to the top: under the composer again.
  const back = await scroll(-5000);
  at(back, 'back at the top', back.composer?.bottom, "the composer's foot");
  await p.close();
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
