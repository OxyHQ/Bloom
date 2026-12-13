// node shell-topbar.mjs <dist> : an AppShell with a top bar (Accounts' frame): from md the bar is pinned as the first row of a window-high shell, the sidebar
// fills the room under it and nothing past it, and the content scrolls, not the page; below md the page is the document.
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
// A shell with a top bar: from md the window's height is the shell's, the bar its first row (it never moves), the sidebar fills the room under it and
// nothing past it, and the main panel scrolls, not the page. Below md the bar is not drawn and the page is the document, as without one.
for (const [w, h] of [
  [1280, 800],
  [900, 800],
  [390, 844],
]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(`http://localhost:${server.address().port}/`);
  await p.waitForTimeout(1000);
  const tag = `${w}x${h}`;
  const where = (t) =>
    p.evaluate((t) => {
      const e = [...document.querySelectorAll('.bl-text')].find((n) => n.textContent === t);
      const r = e?.getBoundingClientRect();
      return r && r.width > 0
        ? { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left) }
        : null;
    }, t);
  const page = () => p.evaluate(() => ({ y: scrollY, h: document.scrollingElement.scrollHeight }));
  const bar0 = await where('Top mark');
  const row0 = await where('Row 0');
  const side = w >= 1024 ? 'Nav foot' : 'Rail foot';
  const foot0 = await where(side);
  // Over the main panel, beside the sidebar (or the rail).
  await p.mouse.move(Math.min(400, w / 2), h / 2);
  await p.mouse.wheel(0, 600);
  await p.waitForTimeout(400);
  const bar1 = await where('Top mark');
  const row1 = await where('Row 0');
  const foot1 = await where(side);
  const s1 = await page();
  if (w >= 768) {
    check(
      `${tag}: the top bar is the first row (${bar0?.top})`,
      bar0 !== null && bar0.top >= 0 && bar0.top < 64,
      JSON.stringify(bar0),
    );
    check(
      `${tag}: the page never scrolls (${JSON.stringify(s1)})`,
      s1.y === 0 && s1.h <= h,
      JSON.stringify(s1),
    );
    check(
      `${tag}: the main panel scrolls its screen (${row0?.top} -> ${row1?.top})`,
      row0 !== null && (row1 === null || row1.top < row0.top),
    );
    check(
      `${tag}: the bar stays where it is (${bar0?.top} -> ${bar1?.top})`,
      bar0 !== null && bar1 !== null && bar0.top === bar1.top,
    );
    check(
      `${tag}: the sidebar's foot is at the window's foot, not past it (${foot0?.bottom}, ${foot1?.bottom} of ${h})`,
      foot0 !== null &&
        foot1 !== null &&
        foot0.bottom <= h &&
        foot0.bottom >= h - 80 &&
        foot0.bottom === foot1.bottom,
      JSON.stringify({ foot0, foot1 }),
    );
  } else {
    check(`${tag}: no top bar below md`, bar0 === null && bar1 === null);
    check(`${tag}: the page is the document (${s1.y})`, s1.y > 0, JSON.stringify(s1));
  }
  await p.close();
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
