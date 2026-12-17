// node map-overlays.mjs <dist> <prefix> : BloomUI's map overlays in a real browser. The controls are a column of Bloom's large round
// buttons, 8 apart (find me, zoom in over zoom out 4 apart, tilt), find me and tilt pressed while on; the zoom buttons zoom. The area
// search is a button that searches, and its "as I move" form a 40 tall pill whose checkbox turns on.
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

const p = await (await b.newContext({ viewport: { width: 600, height: 800 } })).newPage();
const logs = [];
p.on('pageerror', (e) => logs.push(e.message));
await p.goto(`http://localhost:${port}/`);
await p.waitForTimeout(1500);

const text = (id) =>
  p.evaluate((id) => document.querySelector(`[data-testid="${id}"]`)?.textContent, id);
const box = (label) =>
  p.evaluate((label) => {
    const n = document.querySelector(`[aria-label="${label}"]`);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    return {
      x: r.left,
      y: r.top,
      w: r.width,
      h: r.height,
      pressed: n.getAttribute('aria-pressed'),
    };
  }, label);
const locate = await box('Show my location');
const plus = await box('Zoom in');
const minus = await box('Zoom out');
const tilt = await box('Tilt the map');
check(
  'four round buttons, 44 square',
  [locate, plus, minus, tilt].every((b) => b && near(b.w, 44) && near(b.h, 44)),
  JSON.stringify([locate, plus, minus, tilt]),
);
if (locate && plus && minus && tilt) {
  check(
    'find me, zoom in, zoom out, tilt top to bottom, one column',
    locate.y < plus.y && plus.y < minus.y && minus.y < tilt.y && near(locate.x, tilt.x),
  );
  check(
    'the stack is 8 apart',
    near(plus.y - (locate.y + locate.h), 8, 1.5),
    `${plus.y - (locate.y + locate.h)}`,
  );
  check(
    'zoom in is 4 over zoom out',
    near(minus.y - (plus.y + plus.h), 4, 1.5),
    `${minus.y - (plus.y + plus.h)}`,
  );
}
await p.click('[aria-label="Zoom in"]');
await p.waitForTimeout(200);
check('zoom in zooms', (await text('zoom')) === 'zoom 11', await text('zoom'));
await p.click('[aria-label="Show my location"]');
await p.waitForTimeout(200);
const following = await box('Stop following my location');
check(
  'find me is pressed while the map follows',
  following?.pressed === 'true',
  JSON.stringify(following),
);
await p.click('[aria-label="Tilt the map"]');
await p.waitForTimeout(200);
check('tilt is pressed while tilted', (await box('Flatten the map'))?.pressed === 'true');
await p.click('text=Search this area');
await p.waitForTimeout(200);
check(
  'the area search searches',
  (await text('state')) === 'searched 1 live false',
  await text('state'),
);
const pill = await p.evaluate(() => {
  let n = [...document.querySelectorAll('*')].find(
    (e) => e.textContent === 'Search as I move the map' && e.children.length === 0,
  );
  while (n && n.getBoundingClientRect().height < 39) n = n.parentElement;
  return n ? n.getBoundingClientRect().height : null;
});
check('the "as I move" pill is 40 tall', pill !== null && near(pill, 40), String(pill));
await p.click('text=Search as I move the map');
await p.waitForTimeout(200);
check(
  'its checkbox turns on',
  (await text('state')) === 'searched 1 live true',
  await text('state'),
);
check('no page errors', logs.length === 0, logs.join(' | '));

await b.close();
server.close();
process.exit(bad ? 1 : 0);
