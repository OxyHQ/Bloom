// node stepper.mjs <dist> : BloomUI's Stepper in the browser: a md stepper's round buttons 36 across and 12 from its value, which is 32
// wide at least; a sm one's 32 and 8; the − disabled at the floor and the + at the ceiling; a press steps the value; at the floor with
// onRemove the − is a Remove button that calls it; a row's title over its description, 16 above and below, and its hairline.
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

const p = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage();
await p.goto(`http://localhost:${server.address().port}/`);
await p.waitForTimeout(1000);
const parts = (id) =>
  p.evaluate((id) => {
    const root = document.querySelector(`[data-testid="${id}"]`);
    if (!root) return undefined;
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, width: r.width, height: r.height };
    };
    const buttons = [...root.querySelectorAll('button')].map((e) => ({
      name: e.getAttribute('aria-label'),
      disabled: e.disabled || e.getAttribute('aria-disabled') === 'true',
      box: box(e),
    }));
    const value = [...root.querySelectorAll('*')].find(
      (e) => e.children.length === 0 && /^\d+$/.test(e.textContent.trim()),
    );
    return {
      root: box(root),
      buttons,
      value: value && { text: value.textContent, box: box(value) },
    };
  }, id);

const md = await parts('md');
check(
  'md: two buttons and the value',
  md && md.buttons.length === 2 && md.value,
  JSON.stringify(md),
);
if (md && md.buttons.length === 2 && md.value) {
  check(
    'md: the buttons are 36 across',
    md.buttons.every((x) => near(x.box.width, 36) && near(x.box.height, 36)),
    JSON.stringify(md.buttons),
  );
  check('md: the value is 32 wide at least', md.value.box.width >= 31.5, JSON.stringify(md.value));
  check(
    'md: 12 between a button and the value',
    near(md.value.box.left - md.buttons[0].box.right, 12, 1.5),
    JSON.stringify(md),
  );
  check(
    'md: − is disabled at the floor',
    md.buttons[0].disabled && !md.buttons[1].disabled,
    JSON.stringify(md.buttons),
  );
  await p.getByRole('button', { name: 'Increase' }).first().click();
  await p.waitForTimeout(200);
  const up = await parts('md');
  check(`md: + steps the value (${up.value?.text})`, up.value?.text === '2', '');
  check(
    'md: + is disabled at the ceiling',
    up.buttons[1].disabled && !up.buttons[0].disabled,
    JSON.stringify(up.buttons),
  );
}
const sm = await parts('sm');
check(
  'sm: the buttons are 32 across, 8 from the value',
  sm &&
    sm.buttons.every((x) => near(x.box.width, 32)) &&
    near(sm.value.box.left - sm.buttons[0].box.right, 8, 1.5),
  JSON.stringify(sm),
);
const basket = await parts('basket');
check(
  'basket: at the floor the − is Remove',
  basket?.buttons[0]?.name === 'Remove',
  JSON.stringify(basket?.buttons),
);
await p.getByRole('button', { name: 'Remove' }).click();
await p.waitForTimeout(200);
const removed = await p.evaluate(
  () => document.querySelector('[data-testid="removed"]')?.textContent,
);
check(`basket: Remove calls onRemove (${removed})`, removed === 'removed', '');
const row = await p.evaluate(() => {
  const root = document.querySelector('[data-testid="row"]');
  if (!root) return undefined;
  const s = getComputedStyle(root);
  const title = [...root.querySelectorAll('*')].find(
    (e) => e.children.length === 0 && e.textContent === 'Children',
  );
  const r = root.getBoundingClientRect();
  return {
    paddingTop: s.paddingTop,
    paddingBottom: s.paddingBottom,
    border: s.borderBottomWidth,
    titleTop: title && title.getBoundingClientRect().top - r.top,
  };
});
check(
  'row: 16 above and below, a hairline under it',
  row && row.paddingTop === '16px' && row.paddingBottom === '16px' && row.border !== '0px',
  JSON.stringify(row),
);
await b.close();
server.close();
process.exit(bad ? 1 : 0);
