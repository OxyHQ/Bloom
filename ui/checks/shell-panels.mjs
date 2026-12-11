// node shell-panels.mjs <dist> <prefix> : AppShell's columns are bounded viewports, each a screen with its own scroll.
// At 1280 and 1024 sidebar, main and the two context cells scroll alone (each screen is the scroller of its content, as tall as its cell), keep their
// toolbar at their top with its soft edge; at 390 only main shows, with the bar at the window's foot and no sidebar or context.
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
for (const [w, h, expected] of [
  [1280, 800, ['Nav', 'Main', 'CtxB', 'CtxC']],
  [1024, 800, ['Nav', 'Main', 'CtxB', 'CtxC']],
  [390, 844, ['Main']],
]) {
  const p = await (
    await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })
  ).newPage();
  const logs = [];
  p.on('pageerror', (e) => logs.push(e.message));
  await p.goto(`http://localhost:${port}/`);
  await p.waitForTimeout(1200);
  const read = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('.bl-top-toolbar-screen')]
        .filter(
          (s) => getComputedStyle(s).display !== 'contents' && s.getBoundingClientRect().width > 0,
        )
        .map((s) => {
          const r = s.getBoundingClientRect();
          // The document-scroll design: a screen's lists are in the flow of whatever scrolls the screen; in a bounded shell's cell that is the screen itself
          // (`nodes.css`), its toolbar sticky at its top, the soft edge the bar's own fade (its `::before`).
          const sc = s;
          const bar = s.querySelector(':scope > .bl-top-toolbar');
          return {
            name: s.querySelector('.bl-top-toolbar-title-name')?.textContent,
            top: Math.round(r.top),
            bottom: Math.round(r.bottom),
            left: Math.round(r.left),
            w: Math.round(r.width),
            h: Math.round(r.height),
            st: sc ? Math.round(sc.scrollTop) : null,
            ov: sc ? getComputedStyle(sc).overflowY : null,
            max: sc ? sc.scrollHeight - sc.clientHeight : 0,
            edge: bar ? getComputedStyle(bar, '::before').backgroundImage : 'none',
            barTop: bar ? Math.round(bar.getBoundingClientRect().top) : null,
          };
        }),
    );
  const tag = `${w}x${h}`;
  const start = await read();
  check(
    `${tag}: screens drawn are ${expected.join(', ')}`,
    JSON.stringify(start.map((s) => s.name)) === JSON.stringify(expected),
    JSON.stringify(start.map((s) => s.name)),
  );
  check(
    `${tag}: each is a bounded viewport that scrolls inside itself`,
    start.length > 0 && start.every((s) => s.ov === 'auto' && s.max > 100),
    JSON.stringify(start.map((s) => [s.name, s.ov, s.max])),
  );
  check(
    `${tag}: the document does not scroll`,
    await p.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight),
    '',
  );
  console.log('     boxes', JSON.stringify(start.map((s) => [s.name, s.left, s.top, s.w, s.h])));
  const names = start.map((s) => s.name);
  for (const [i, name] of names.entries()) {
    await p.evaluate((i) => {
      const sc = [...document.querySelectorAll('.bl-top-toolbar-screen')].filter(
        (s) => getComputedStyle(s).display !== 'contents' && s.getBoundingClientRect().width > 0,
      )[i];
      sc.scrollTop = 200;
    }, i);
    await p.waitForTimeout(250);
    const now = await read();
    check(
      `${tag}: ${name} scrolls (${now[i].st}) and its top edge is constant (${start[i].top} -> ${now[i].top})`,
      now[i].st === 200 && now[i].top === start[i].top && now[i].bottom === start[i].bottom,
      JSON.stringify(now[i]),
    );
    check(
      `${tag}: ${name}'s toolbar stays at its top while it scrolls, with its soft edge (the bar's own fade)`,
      /gradient/.test(now[i].edge) && now[i].barTop === now[i].top,
      JSON.stringify(now[i]),
    );
  }
  const bar = await p.evaluate(() => {
    const e = [...document.querySelectorAll('.bl-text')].find((n) => n.textContent === 'Tab Home');
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return r.width > 0 ? Math.round(r.bottom) : 'hidden';
  });
  check(
    `${tag}: the bottom bar ${w < 1024 ? 'is at the window foot' : 'is not drawn'} (${bar})`,
    w < 1024
      ? typeof bar === 'number' && bar > h - 60 && bar <= h
      : bar === 'hidden' || bar === null,
    String(bar),
  );
  if (logs.length) console.log('     errors', logs.join(' | '));
  await p.screenshot({ path: `${prefix}-${w}.png` });
  await p.close();
}
await b.close();
server.close();
process.exit(bad ? 1 : 0);
