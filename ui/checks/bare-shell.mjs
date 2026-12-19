// node bare-shell.mjs <dist> <prefix> : a shell of the screen alone (no sidebar, no context, not framed) draws a screen's primary action at
// the main panel's foot, in a real browser: the FAB is in sight at 390, 900 and 1280, near the window's trailing edge and foot, and a press
// on it runs the screen's action.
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

for (const width of [390, 900, 1280]) {
  const p = await (await b.newContext({ viewport: { width, height: 800 } })).newPage();
  const logs = [];
  p.on('pageerror', (e) => logs.push(e.message));
  await p.goto(`http://localhost:${port}/`);
  await p.waitForTimeout(1500);
  const fab = await p.evaluate(() => {
    for (const n of document.querySelectorAll('[aria-label="New folder"]')) {
      const r = n.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== 'hidden') {
        return { right: r.right, bottom: r.bottom, width: r.width };
      }
    }
    return null;
  });
  check(`${width}: the screen's action is drawn`, fab != null);
  check(
    `${width}: at the trailing end and the foot`,
    fab != null && fab.right > width - 40 && fab.bottom > 800 - 40,
    JSON.stringify(fab),
  );
  if (fab != null) {
    await p.click('[aria-label="New folder"]');
    await p.waitForTimeout(200);
    const pressed = await p.evaluate(
      () => document.querySelector('[data-testid="pressed"]')?.textContent ?? '',
    );
    check(`${width}: a press runs the screen's action`, pressed === 'pressed: 1', pressed);
  }
  check(`${width}: no page errors`, logs.length === 0, logs.join(' | '));
}

await b.close();
server.close();
process.exit(bad ? 1 : 0);
