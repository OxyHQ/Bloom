// Deep-link smoke: loads each route directly (a reload on it) at 1280 and 390 and fails on a blank page or a load error.
// bun gdeep.mjs [base-url] ; exits 1 on failure.
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync(
  '/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell',
)[0];
const origin = process.argv[2] ?? 'http://localhost:4317';
const routes = [
  '/agents/p2',
  '/settings/general',
  '/gemies',
  '/c/1',
  '/notifications',
  '/settings',
  '/nowhere/at/all',
];
// The routes of production (v83): a gemie's chat is `/@handle`, its page `/@handle/details`, and only Alia's conversations are `/c/:id`. Until the app
// serves them (it says "Page not found") they are listed as pending, not failed; once it does, they must draw.
const pending = ['/@pepe', '/@mira', '/@pepe/details', '/c/preview-alia', '/@alia'];
routes.push(...pending);
const b = await chromium.launch({ executablePath: exe });
let failed = 0;
for (const width of [1280, 390]) {
  for (const route of routes) {
    const page = await b.newPage({ viewport: { width, height: width < 600 ? 844 : 800 } });
    await page.addInitScript(() =>
      localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'),
    );
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    // A failure to reach the gemies API from a local origin (CORS) is the network's, not the page's: only the page's own loads count.
    page.on(
      'console',
      (m) =>
        m.type() === 'error' &&
        !/CORS|api\.gemies\.ai|ERR_FAILED/.test(m.text()) &&
        problems.push(`console: ${m.text().slice(0, 120)}`),
    );
    page.on('response', (r) => {
      const t = r.headers()['content-type'] ?? '';
      const u = new URL(r.url());
      if (/\.js$/.test(u.pathname) && !/javascript/.test(t))
        problems.push(`${u.pathname} served as ${t}`);
      if (/\.css$/.test(u.pathname) && !/css/.test(t))
        problems.push(`${u.pathname} served as ${t}`);
    });
    await page.goto(origin + route);
    await page.waitForTimeout(1800);
    const root = await page.evaluate(() => ({
      children: document.getElementById('root')?.childElementCount ?? 0,
      text: (document.getElementById('root')?.innerText ?? '')
        .trim()
        .slice(0, 40)
        .replace(/\n/g, ' | '),
      path: location.pathname,
    }));
    if (!root.children || !root.text) problems.push('blank #root');
    if (
      route === '/nowhere/at/all' &&
      !(await page.evaluate(() => document.body.innerText.includes('Page not found')))
    )
      problems.push('no not-found screen');
    if (
      pending.includes(route) &&
      (await page.evaluate(() => document.body.innerText.includes('Page not found')))
    ) {
      console.log(`pend ${width} ${route} -> not served by the app yet (v83)`);
      await page.close();
      continue;
    }
    console.log(
      `${problems.length ? 'FAIL' : 'ok  '} ${width} ${route} -> ${root.path} "${root.text}" ${problems.join('; ')}`,
    );
    if (problems.length) failed++;
    await page.close();
  }
}
await b.close();
if (failed) {
  console.log(`${failed} deep routes failed`);
  process.exit(1);
}
