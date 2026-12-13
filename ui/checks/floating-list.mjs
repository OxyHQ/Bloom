// node floating-list.mjs <dist> : a list's floating view (`.floatingContent`, an "N new posts" pill) hangs from the foot of the row the list pins (`.stickyIndices`, a
// profile's tab strip), never over it: under the strip where it sits in the flow (the page at its top) and under it once it is stuck under the screen's top toolbar,
// at a desktop and a phone width. The browser places it (anchor positioning); nothing is measured by a script.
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
  // The strip the list pins, the pill and the screen's top toolbar, in the window's coordinates.
  const boxes = () =>
    p.evaluate(() => {
      const box = (e) => {
        const r = e?.getBoundingClientRect();
        return r && r.height > 0 ? { top: r.top, bottom: r.bottom } : null;
      };
      return {
        strip: box(document.querySelector('.bl-vlist-row[data-pinned] > [data-sticky="top"]')),
        pill: box(document.querySelector('.bl-vlist-floating > *')),
        toolbar: box(document.querySelector('.bl-top-toolbar')),
      };
    });
  const under = (s, label) => {
    const d = JSON.stringify(s);
    check(
      `${tag} ${label}: the strip and the pill are drawn`,
      s.strip !== null && s.pill !== null,
      d,
    );
    if (!s.strip || !s.pill) return;
    check(
      `${tag} ${label}: the pill hangs from the strip's foot (${s.pill.top.toFixed(1)} at ${s.strip.bottom.toFixed(1)})`,
      Math.abs(s.pill.top - s.strip.bottom) <= 1,
      d,
    );
    check(
      `${tag} ${label}: the pill is under the toolbar (${s.pill.top.toFixed(1)} >= ${s.toolbar?.bottom.toFixed(1)})`,
      !s.toolbar || s.pill.top >= s.toolbar.bottom - 1,
      d,
    );
  };
  // The page at its top: the strip sits in the flow under the summary, the pill under it.
  under(await boxes(), 'at the top');
  // Scrolled: the strip is stuck under the toolbar, the pill still under it.
  await p.mouse.move(w / 2, h / 2);
  await p.mouse.wheel(0, 900);
  await p.waitForTimeout(400);
  const stuck = await boxes();
  check(
    `${tag} scrolled: the strip is stuck (${stuck.strip?.top.toFixed(1)}, toolbar foot ${stuck.toolbar?.bottom.toFixed(1)})`,
    stuck.strip !== null && stuck.strip.top >= 0 && stuck.strip.top < h / 4,
    JSON.stringify(stuck),
  );
  under(stuck, 'scrolled');
  await p.close();
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
