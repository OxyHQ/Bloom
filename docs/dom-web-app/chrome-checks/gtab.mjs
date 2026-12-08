import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const b = await chromium.launch({ executablePath: exe });
let ok = true;
const check = (n, c, d = '') => {
  console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : '  ' + d}`);
  ok = ok && c;
};
for (const w of [390, 1280]) {
  const p = await b.newPage({ viewport: { width: w, height: 844 }, colorScheme: 'dark' });
  await p.addInitScript(() =>
    localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
  );
  await p.goto((process.env.BASE ?? 'http://localhost:4317') + '/');
  await p.waitForTimeout(3000);
  if (w < 600) {
    await p.click('.bl-bottom-tab[aria-label="Activity"]');
    await p.waitForTimeout(1500);
    await p.click('.bl-bottom-tab[aria-label="Alia"]');
    await p.waitForTimeout(1200);
  }
  const r = await p.evaluate(() => {
    const bar = document.querySelector('.bl-bottom-bar');
    const vis =
      bar &&
      getComputedStyle(bar).display !== 'none' &&
      (bar.querySelector('.bl-bottom-tab')?.getBoundingClientRect().height ?? 0) > 0;
    const tabs = bar
      ? [...bar.querySelectorAll('[role=tab], button, a')].map((t) => ({
          label: t.getAttribute('aria-label') || t.textContent.trim().slice(0, 12),
          x: Math.round(t.getBoundingClientRect().x),
          w: Math.round(t.getBoundingClientRect().width),
          badge: !!t.querySelector('[class*=badge]'),
        }))
      : [];
    return {
      vis,
      tabs,
      rect: bar
        ? [
            Math.round(bar.getBoundingClientRect().y),
            Math.round(bar.getBoundingClientRect().height),
          ]
        : null,
    };
  });
  console.log(w, JSON.stringify(r));
  if (w < 600) {
    check('390: the bar is drawn with three tabs', r.vis && r.tabs.length >= 3, JSON.stringify(r));
    check(
      '390: the Activity tab has its badge',
      r.tabs.some((t) => t.badge),
      JSON.stringify(r.tabs),
    );
    await p.screenshot({
      path: '/tmp/gshots/wa4/tabbar-390.png',
      clip: { x: 0, y: 744, width: 390, height: 100 },
    });
  } else check('1280: no bar', !r.vis, JSON.stringify(r));
  await p.close();
}
await b.close();
process.exit(ok ? 0 : 1);
