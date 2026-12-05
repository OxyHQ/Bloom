// bun grestore.mjs : the browser restores the document's scroll on back and forward, with no code of ours (history.scrollRestoration stays auto).
import { createRequire } from 'node:module';
import { globSync } from 'node:fs';
const require = createRequire('/Users/nate/Developer/OxyHQ/Gemies/package.json');
const { chromium } = require('playwright-core');
const exe = globSync('/Users/nate/.cache/puppeteer/chrome-headless-shell/*/chrome-headless-shell-mac-arm64/chrome-headless-shell')[0];
const b = await chromium.launch({ executablePath: exe, ignoreDefaultArgs: ['--hide-scrollbars'] });
let bad = 0; const check = (n, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${ok ? '' : '  ' + d}`); if (!ok) bad++; };
for (const [w, h] of [[390, 480], [1280, 480]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' })).newPage();
  await p.addInitScript(() => localStorage.setItem('bloom.kv:gemies.preferences:previewSession', 'true'));
  await p.goto('http://localhost:4317/settings'); await p.waitForTimeout(2500);
  check(`${w}: history.scrollRestoration is auto`, (await p.evaluate(() => history.scrollRestoration)) === 'auto');
  await p.evaluate(() => scrollTo(0, 260)); await p.waitForTimeout(300);
  const y0 = await p.evaluate(() => scrollY);
  await p.evaluate(() => { const row = [...document.querySelectorAll('.bl-chat-pane button, .bl-chat-pane a, .bl-chat-pane [role=button]')].find((e) => /Writing Style/.test(e.textContent)); row.click(); }); await p.waitForTimeout(1200);
  const url1 = p.url();
  const ya = await p.evaluate(() => scrollY);
  await p.goBack(); await p.waitForTimeout(1500);
  const y1 = await p.evaluate(() => scrollY);
  check(`${w}: a pushed screen opens (${url1.replace('http://localhost:4317', '')}, scrollY ${y0} -> ${ya})`, url1.endsWith('/settings') === false);
  check(`${w}: back restores the scroll (${y0} -> ${y1})`, Math.abs(y1 - y0) <= 2, `${y0} -> ${y1}`);
  await p.close();
}
await b.close(); process.exit(bad ? 1 : 0);
