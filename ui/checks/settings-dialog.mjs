// node settings-dialog.mjs <dist> <prefix> : SettingsDialog draws its pages, not an empty pane under their titles.
// At 1280 the rail and the page side by side: the first page's content is in sight inside the panel, another row shows its page (a long one that scrolls
// inside the pane, its toolbar still at the pane's top), and a page that opens a page under it shows that one. At 390 (the compact dialog) the list, a row's page
// in sight, and Back to the list. A page's toolbar screen took only its toolbar's height once each pane had its TopToolbar, and every page drew empty.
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
const [dist, prefix] = process.argv.slice(2);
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
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`);
  if (!ok) bad++;
};

/**
 * Where a text is: its box, and whether all of it is in sight, inside the room every box around it that clips (a scroll, the panel) leaves. A text in a
 * scroll 0 high is in the DOM, and even what the browser hits at its point, but none of it is drawn.
 */
const seen = (p, text) =>
  p.evaluate((text) => {
    // `null`: the close of the page's toolbar (the one drawn).
    const node =
      text === null
        ? [...document.querySelectorAll('.bl-dialog .bl-top-toolbar-close')].find(
            (n) => n.getBoundingClientRect().width > 0,
          )
        : [...document.querySelectorAll('.bl-dialog .bl-text, .bl-dialog .bl-button')].find(
            (n) => n.textContent.trim() === text,
          );
    if (!node) return { found: false };
    const r = node.getBoundingClientRect();
    let room = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
    for (let e = node.parentElement; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const b = e.getBoundingClientRect();
      room = {
        top: Math.max(room.top, b.top),
        left: Math.max(room.left, b.left),
        bottom: Math.min(room.bottom, b.bottom),
        right: Math.min(room.right, b.right),
      };
    }
    return {
      found: true,
      box: [r.left, r.top, r.width, r.height].map(Math.round),
      room: [room.left, room.top, room.right - room.left, room.bottom - room.top].map(Math.round),
      inside:
        r.height > 0 &&
        r.top >= room.top - 0.5 &&
        r.bottom <= room.bottom + 0.5 &&
        r.left >= room.left - 0.5 &&
        r.right <= room.right + 0.5,
    };
  }, text);
const inSight = (s) => s.found && s.inside;
const press = (p, label) =>
  p.evaluate((label) => {
    const n = [...document.querySelectorAll('.bl-dialog [role=button], .bl-dialog button')].find(
      (e) => e.getAttribute('aria-label') === label || e.textContent.trim() === label,
    );
    n?.click();
    return !!n;
  }, label);

for (const [w, h] of [
  [1280, 800],
  [390, 844],
]) {
  const tag = `${w}x${h}`;
  const p = await (
    await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })
  ).newPage();
  const logs = [];
  p.on('pageerror', (e) => logs.push(e.message));
  await p.goto(`http://localhost:${port}/`);
  await p.waitForTimeout(1000);
  await p.getByText('Open settings').click();
  await p.waitForTimeout(600);
  if (w >= 768) {
    let s = await seen(p, 'Account content');
    check(
      `${tag}: the first page's content is in sight in the panel`,
      inSight(s),
      JSON.stringify(s),
    );
    s = await seen(p, null);
    check(`${tag}: the page's toolbar keeps its close in sight`, inSight(s), JSON.stringify(s));
    await press(p, 'Appearance');
    await p.waitForTimeout(400);
    s = await seen(p, 'Appearance row 0');
    check(`${tag}: a row shows its page`, inSight(s), JSON.stringify(s));
    const pane = await p.evaluate(() => {
      const sc = document.querySelector('.bl-dialog .bl-top-toolbar-viewport .bl-scroll');
      const panel = document.querySelector('.bl-dialog').getBoundingClientRect();
      if (!sc) return null;
      const before = document
        .querySelector('.bl-dialog .bl-top-toolbar')
        .getBoundingClientRect().top;
      sc.scrollTop = 300;
      return {
        client: sc.clientHeight,
        scrolled: sc.scrollTop,
        panel: Math.round(panel.height),
        barStays:
          document.querySelector('.bl-dialog .bl-top-toolbar').getBoundingClientRect().top ===
          before,
      };
    });
    check(
      `${tag}: a long page scrolls inside the pane, the pane the panel's height under its toolbar`,
      !!pane &&
        pane.client > pane.panel - 120 &&
        Math.abs(pane.scrolled - 300) < 1 &&
        pane.barStays,
      JSON.stringify(pane),
    );
    await press(p, 'Account');
    await p.waitForTimeout(400);
    await press(p, 'Open blocked');
    await p.waitForTimeout(400);
    s = await seen(p, 'Blocked content');
    check(`${tag}: a page opened from a page is in sight`, inSight(s), JSON.stringify(s));
  } else {
    let s = await seen(p, 'Account');
    check(`${tag}: the list is in sight`, inSight(s), JSON.stringify(s));
    await press(p, 'Account');
    await p.waitForTimeout(400);
    s = await seen(p, 'Account content');
    check(`${tag}: a row's page is in sight`, inSight(s), JSON.stringify(s));
    s = await seen(p, null);
    check(`${tag}: the page's toolbar keeps its close in sight`, inSight(s), JSON.stringify(s));
    await press(p, 'Open blocked');
    await p.waitForTimeout(400);
    s = await seen(p, 'Blocked content');
    check(`${tag}: a page opened from a page is in sight`, inSight(s), JSON.stringify(s));
    await press(p, 'Back');
    await p.waitForTimeout(400);
    s = await seen(p, 'Appearance');
    check(`${tag}: Back returns to the list`, inSight(s), JSON.stringify(s));
  }
  check(`${tag}: no page errors`, logs.length === 0, logs.join(' | '));
  await p.screenshot({ path: `${prefix}-settings-${w}.png` });
  await p.close();
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
