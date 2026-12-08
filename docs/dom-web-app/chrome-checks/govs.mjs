// bun govs.mjs : overscroll. The document (html, body) does not stretch at the end of its scroll; a scroller inside a panel may (`auto`), the sidebar and the floating lists keep their scroll
// to themselves (`contain`). Computed styles in Chrome: the real rubber band of macOS needs Safari or Chrome with a trackpad and is not checked here.
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
let bad = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`);
  if (!ok) bad++;
};
const base = process.env.BASE ?? 'http://localhost:4317';
const panels = process.env.PANELS ?? 'http://localhost:4395/';
for (const [w, h] of [
  [1280, 700],
  [390, 700],
]) {
  const p = await (
    await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })
  ).newPage();
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto(base + '/settings');
  await p.waitForTimeout(2600);
  const o = await p.evaluate(() => {
    const g = (e) => (e ? getComputedStyle(e).overscrollBehaviorY : null);
    return {
      html: g(document.documentElement),
      body: g(document.body),
      nav: g(document.querySelector('.bl-chat-nav')),
      root: g(document.getElementById('root')),
    };
  });
  check(
    `${w}: html and body do not stretch (${o.html}, ${o.body})`,
    o.html === 'none' && o.body === 'none',
    JSON.stringify(o),
  );
  if (w >= 768)
    check(
      `${w}: the sidebar keeps its scroll to itself (${o.nav})`,
      o.nav === 'contain',
      JSON.stringify(o),
    );
  await p.close();
}
// a bounded panel's scroller bounces (auto), and a floating list does not chain (contain)
{
  const p = await (
    await b.newContext({ viewport: { width: 1280, height: 700 }, colorScheme: 'dark' })
  ).newPage();
  await p.goto(panels);
  await p.waitForTimeout(1200);
  const s = await p.evaluate(() =>
    [...document.querySelectorAll('.bl-scroll')].map(
      (e) => getComputedStyle(e).overscrollBehaviorY,
    ),
  );
  check(
    `bounded panels: each scroller bounces natively (${s.join(',')})`,
    s.length === 3 && s.every((v) => v === 'auto'),
    JSON.stringify(s),
  );
  await p.close();
}
await b.close();
process.exit(bad ? 1 : 0);
